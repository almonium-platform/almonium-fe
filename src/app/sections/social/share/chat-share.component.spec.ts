import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {AnalyticsService} from '../../../services/analytics/analytics.service';
import {PrivateChatService} from '../../../services/private-chat.service';
import {UserInfoService} from '../../../services/user-info.service';
import {SharedLinkService} from '../../shared-link/shared-link.service';
import {SocialService} from '../social.service';
import {ChatShareComponent} from './chat-share.component';
import {recipients} from './chat-share';

describe('ChatShareComponent', () => {
  it('opens sent chats in a separate tab and dismisses the sheet', () => {
    TestBed.configureTestingModule({
      imports: [ChatShareComponent],
      providers: [
        provideRouter([]),
        ...[UserInfoService, SharedLinkService, SocialService, AnalyticsService, PrivateChatService]
          .map(provide => ({provide, useValue: {}})),
      ],
    });
    const fixture = TestBed.createComponent(ChatShareComponent);
    const component = fixture.componentInstance;
    const friend = {username: 'Anna', id: 'anna', relationshipId: 'link-anna', avatarUrl: null, relationshipStatus: 'FRIENDS'};
    // eslint-disable-next-line @typescript-eslint/dot-notation -- Seed the protected signal without sending chat messages.
    component['sent'].set(recipients('me', 'Saved', [friend], [], key => 'private_' + key));
    const dismissed = jasmine.createSpy('dismiss');
    component.dismiss.subscribe(dismissed);
    fixture.detectChanges();

    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a.row'));
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/social?chat=saved', '/social?chat=link-anna']);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.relList.contains('noopener')).toBeTrue();
    }
    links[1].addEventListener('click', event => event.preventDefault());
    links[1].click();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
