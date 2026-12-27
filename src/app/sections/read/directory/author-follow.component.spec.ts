import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of, throwError} from 'rxjs';
import {UserInfoService} from '../../../services/user-info.service';
import {AuthorFollowComponent} from './author-follow.component';
import {DirectoryService} from './directory.service';

describe('AuthorFollowComponent', () => {
  function render(signedIn: boolean) {
    const user = of(signedIn ? {id: 'reader'} : null);
    const service = {following: jasmine.createSpy().and.returnValue(of([])),
      changeFollow: jasmine.createSpy().and.returnValue(of(undefined))};
    TestBed.configureTestingModule({imports: [AuthorFollowComponent], providers: [provideRouter([]),
      {provide: UserInfoService, useValue: {loadUserInfo: () => user, userInfo$: user}},
      {provide: DirectoryService, useValue: service},
    ]});
    const fixture = TestBed.createComponent(AuthorFollowComponent);
    fixture.componentRef.setInput('person', 'Q42');
    fixture.componentRef.setInput('slug', 'writer');
    fixture.detectChanges();
    return {service, fixture, element: fixture.nativeElement as HTMLElement};
  }

  it('returns guests to the author page without fetching private data', () => {
    const {service, element} = render(false);
    expect(service.following).not.toHaveBeenCalled();
    expect(decodeURIComponent(element.querySelector('a')!.href)).toContain('returnUrl=/works/authors/writer');
  });

  it('follows and unfollows the same identity and preserves state on failure', () => {
    const {service, fixture, element} = render(true);
    function toggle() { element.querySelector('button')!.click(); fixture.detectChanges(); }
    toggle();
    expect(service.changeFollow).toHaveBeenCalledWith('Q42', true);
    service.changeFollow.and.returnValue(throwError(() => new Error('offline')));
    toggle();
    expect(service.changeFollow).toHaveBeenCalledWith('Q42', false);
    expect(element.querySelector('[role=alert]')).toBeTruthy();
    service.changeFollow.and.returnValue(of(undefined));
    toggle();
    expect(service.changeFollow.calls.mostRecent().args).toEqual(['Q42', false]);
    expect(element.querySelector('[role=alert]')).toBeNull();
  });
});
