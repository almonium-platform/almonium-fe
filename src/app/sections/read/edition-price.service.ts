import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {initializePaddle} from '@paddle/paddle-js';
import {Observable, catchError, defer, from, map, of, shareReplay, switchMap} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {expectEnum, expectNumber, expectRecord, expectString} from '../../shared/runtime-validation';

/** What having one missing edition made costs this visitor. */
export interface EditionPrice {
  /** As Paddle will charge it where the visitor is, tax included, with no empty cents: "$5". */
  price: string;
  /** A longer original is sold like any other, but work on it starts only once we have looked at it. */
  reviewedOverWords: number;
}

/**
 * The price of having a missing edition made, asked of Paddle for the visitor's own country.
 *
 * The price differs by country, so the amount is never one we remember: a reader in Germany shown the base
 * price would be charged more than the button said. No answer from Paddle means no price, and no price means
 * the edition is not offered at all.
 */
@Injectable({providedIn: 'root'})
export class EditionPriceService {
  private readonly http = inject(HttpClient);

  /** Null where no edition price is configured, or where Paddle could not say what one costs here. */
  readonly price$: Observable<EditionPrice | null> = defer(() => this.load()).pipe(shareReplay(1));

  private load(): Observable<EditionPrice | null> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/billing/config`).pipe(
      map(parseEditionConfig),
      switchMap(config => {
        const priceId = config.editionPriceId;
        if (!priceId) return of(null);
        return from(quote(config.clientToken, config.environment, priceId)).pipe(
          map(price => price ? {price, reviewedOverWords: config.editionReviewedOverWords} : null),
        );
      }),
      catchError(() => of(null)),
    );
  }
}

async function quote(token: string, environment: 'sandbox' | 'production', priceId: string): Promise<string | null> {
  const paddle = await initializePaddle({token, environment});
  if (!paddle) return null;
  const preview = await paddle.PricePreview({items: [{priceId, quantity: 1}]});
  const total = preview.data.details.lineItems[0]?.formattedTotals.total;
  return typeof total === 'string' && total.trim() !== '' ? withoutEmptyCents(total) : null;
}

/**
 * Paddle writes a round price with its cents, "$5.00". The prices are round on purpose, so the button says "$5";
 * an amount that does have cents is left as Paddle wrote it.
 */
export function withoutEmptyCents(formatted: string): string {
  return formatted.replace(/[.,]00(?=\D*$)/, '');
}

interface EditionConfig {
  clientToken: string;
  environment: 'sandbox' | 'production';
  editionPriceId: string | null;
  editionReviewedOverWords: number;
}

function parseEditionConfig(value: unknown): EditionConfig {
  const config = expectRecord(value, 'billing config');
  const priceId = config['editionPriceId'];
  return {
    clientToken: expectString(config['clientToken'], 'billing config.clientToken'),
    environment: expectEnum(config['environment'], ['sandbox', 'production'], 'billing config.environment'),
    editionPriceId: priceId === null || priceId === undefined ? null : expectString(priceId, 'billing config.editionPriceId'),
    editionReviewedOverWords: expectNumber(config['editionReviewedOverWords'], 'billing config.editionReviewedOverWords'),
  };
}
