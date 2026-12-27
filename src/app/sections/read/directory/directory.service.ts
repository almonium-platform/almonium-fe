import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {share, ReplaySubject, timer} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {Directory} from './directory';

@Injectable({providedIn: 'root'})
export class DirectoryService {
  private readonly url = AppConstants.PUBLIC_URL + '/library';
  readonly index = inject(HttpClient).get<Directory>(this.url).pipe(share({
    connector: () => new ReplaySubject<Directory>(1),
    resetOnComplete: () => timer(60000),
  }));

  portrait(file: string): string {
    return this.url + '/portraits/' + encodeURIComponent(file);
  }
}
