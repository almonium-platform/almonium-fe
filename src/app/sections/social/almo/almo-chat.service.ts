import {HttpClient, HttpEventType} from '@angular/common/http';
import {Injectable, inject} from '@angular/core';
import {Observable} from 'rxjs';
import {filter, map} from 'rxjs/operators';
import {expectRecord} from '../../../shared/runtime-validation';
import {UserInfoService} from '../../../services/user-info.service';
import {AppConstants} from '../../../app.constants';
import {AlmoAllowance, AlmoChat, AlmoMemory, AlmoPreferences, AlmoReply, parseAllowance, parseAlmoMemory, parseAlmoPreferences, parseAlmoChats, parseAlmoReply} from './almo-chat.model';

/**
 * The part of Almo's channel that Stream cannot do. The messages travel through Stream like any
 * other chat's; this asks the server for the channels' existence, and for the reply.
 */
@Injectable({providedIn: 'root'})
export class AlmoChatService {
  private readonly http = inject(HttpClient);
  private readonly user = inject(UserInfoService);

  /** One channel per active target language for every signed-in learner. Idempotent. */
  ensureChats(): Observable<AlmoChat[]> {
    return this.http
      .post<unknown>(AppConstants.ALMO_CHATS_URL, {}, {withCredentials: true})
      .pipe(map(value => parseAlmoChats(value)));
  }

  memory(language: string): Observable<AlmoMemory> {
    return this.http.get<unknown>(`${AppConstants.ALMO_CHATS_URL}/${encodeURIComponent(language)}/memory`, {withCredentials: true})
      .pipe(map(parseAlmoMemory));
  }

  saveMemory(language: string, memory: AlmoMemory): Observable<AlmoMemory> {
    return this.http.put<unknown>(`${AppConstants.ALMO_CHATS_URL}/${encodeURIComponent(language)}/memory`, memory, {withCredentials: true})
      .pipe(map(parseAlmoMemory));
  }

  preferences(language: string): Observable<AlmoPreferences> {
    return this.http.get<unknown>(this.preferencesUrl(language), {withCredentials: true})
      .pipe(map(parseAlmoPreferences));
  }

  savePreferences(language: string, preferences: AlmoPreferences): Observable<AlmoPreferences> {
    return this.http.put<unknown>(this.preferencesUrl(language), preferences, {withCredentials: true})
      .pipe(map(parseAlmoPreferences));
  }

  private preferencesUrl(language: string): string {
    return `${AppConstants.ALMO_CHATS_URL}/${encodeURIComponent(language)}/preferences`;
  }

  allowance(): Observable<AlmoAllowance> {
    return this.http.get<unknown>(AppConstants.ALMO_CHATS_URL + '/allowance', {withCredentials: true})
      .pipe(map(value => parseAllowance(value)));
  }

  /** Asks Almo to answer the message the learner just sent in that language's channel. */
  requestReply(language: string, userMessageId: string, preview: (text: string) => void): Observable<AlmoReply> {
    const url = `${AppConstants.ALMO_CHATS_URL}/${encodeURIComponent(language)}/replies`;
    let offset = 0;
    const bridge = this.user.currentUserInfo?.fluentLangs.find((code: string) => code !== language) ?? language;
    return this.http.post(url, {userMessageId, bridge}, {
      params: {stream: 'true'}, withCredentials: true, observe: 'events', reportDownloadProgress: true, responseType: 'text',
    }).pipe(
      map(event => {
        if (event.type === HttpEventType.DownloadProgress && event.partialText) {
          // Progress is cumulative and may stop in the middle of a JSON string.
          const data = event.partialText;
          let end: number;
          while ((end = data.indexOf('\n', offset)) >= 0) {
            const frame = expectRecord(JSON.parse(data.slice(offset, end)), 'Almo frame');
            offset = end + 1;
            if (typeof frame['preview'] === 'string') preview(frame['preview']);
          }
        }
        if (event.type !== HttpEventType.Response) return;
        const last = event.body?.trim().split('\n').at(-1);
        const receipt = expectRecord(last && JSON.parse(last), 'Almo receipt');
        if (typeof receipt['ceilingReached'] !== 'boolean') throw new Error('Missing final Almo reply');
        return parseAlmoReply(receipt);
      }),
      filter((reply): reply is AlmoReply => !!reply),
    );
  }
}
