import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {share, ReplaySubject, timer} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {AuthorShelf, Directory} from './directory';

@Injectable({providedIn: 'root'})
export class DirectoryService {
  private readonly url = AppConstants.PUBLIC_URL + '/library';
  private readonly http = inject(HttpClient);
  private readonly follows = AppConstants.BOOKS_URL + '/author-follows';

  following() {
    return this.http.get<string[]>(this.follows, {withCredentials: true});
  }

  changeFollow(id: string, follow: boolean) {
    return this.http.request<void>(follow ? 'PUT' : 'DELETE', this.follows + '/' + encodeURIComponent(id), {withCredentials: true});
  }

  readonly index = this.cached<Directory>(this.url);
  readonly authors = this.cached<AuthorShelf>(this.url + '/authors');

  private cached<T>(url: string) {
    return this.http.get<T>(url).pipe(share({
      connector: () => new ReplaySubject<T>(1),
      resetOnComplete: () => timer(60000),
    }));
  }

  portrait(file: string): string {
    return this.url + '/portraits/' + encodeURIComponent(file);
  }
}
