import {EMPTY, Observable, catchError, defer, expand, first, map, of, switchMap, takeUntil, timer} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {DiscoverLookup, DiscoverService, DiscoverWanted, DiscoverWantedNews} from './discover.service';

/** How long the server is asked to hold the question of how far an entry being written has come before answering "still". */
export const ENTRY_HOLD_SECONDS = 20;
/** An entry is waited for no longer than this: it usually takes a minute or two. */
export const ENTRY_WAIT_MS = 5 * 60_000;
/** A "still" that came back sooner than this was not held (an older server, or one holding as many as it will): the next question waits this long. */
export const ENTRY_UNHELD_PAUSE_MS = 2_000;
/** After a question that failed, the next one waits this long. */
export const ENTRY_FAILED_PAUSE_MS = 3_000;

export function entryProgressLabel(phase?: string): string | null {
  switch (phase) {
    case 'QUEUED': return $localize`In queue`;
    case 'PREPARING': return $localize`Preparing entry`;
    case 'GENERATING': return $localize`Generating entry`;
    case 'CHECKING': return $localize`Checking entry`;
    case 'PUBLISHING': return $localize`Publishing entry`;
    case 'RETRYING': return $localize`Waiting to retry`;
    default: return null;
  }
}

export function followEntry(service: DiscoverService, shown: DiscoverLookup, entry: string, language: LanguageCode,
                            update: (wanted: DiscoverWanted) => void): Observable<DiscoverWantedNews['state'] | null> {
  if (shown.wanted?.state === 'WRITTEN') return of('WRITTEN');
  const word = shown.wanted!.word;
  let observation = observed(shown.wanted);
  const ask = () => defer(() => {
    const asked = Date.now();
    const result = observation ? service.wanted(entry, language, ENTRY_HOLD_SECONDS, observation) : service.wanted(entry, language, ENTRY_HOLD_SECONDS);
    return result.pipe(
      map(status => {
        const next = observed(status);
        const changed = !!next && observation !== next;
        observation = next;
        if (status.state === 'QUEUED' || status.state === 'WRITING') update({...status, word, state: status.state});
        return {state: status.state, pause: !changed && Date.now() - asked < ENTRY_UNHELD_PAUSE_MS ? ENTRY_UNHELD_PAUSE_MS : 0};
      }),
      catchError(() => of({state: null, pause: ENTRY_FAILED_PAUSE_MS})),
    );
  });
  const pending = (state: DiscoverWantedNews['state'] | null) => state === null || state === 'QUEUED' || state === 'WRITING';
  return ask().pipe(
    expand(({state, pause}) => !pending(state) ? EMPTY : pause ? timer(pause).pipe(switchMap(ask)) : ask()),
    map(({state}) => state), takeUntil(timer(ENTRY_WAIT_MS)), first(state => !pending(state), 'LATER'),
  );
}

function observed(wanted: DiscoverWantedNews | null): string | undefined {
  return wanted?.draft ? `${wanted.phase ?? wanted.state}/${wanted.draft.revision}` : wanted?.phase;
}
