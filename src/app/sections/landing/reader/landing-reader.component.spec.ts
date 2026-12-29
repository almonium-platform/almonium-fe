import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {LandingReaderComponent} from './landing-reader.component';

describe('LandingReaderComponent', () => {
  function setup(narrow = false) {
    spyOn(window, 'matchMedia').and.returnValue({matches: narrow} as MediaQueryList);
    TestBed.configureTestingModule({imports: [LandingReaderComponent], providers: [provideRouter([])]});
    const fixture = TestBed.createComponent(LandingReaderComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const click = (element: Element) => {
      (element as HTMLElement).click();
      fixture.detectChanges();
    };
    const all = (selector: string) => Array.from(host.querySelectorAll(selector));
    const lit = (selector: string) => all(`${selector} .unit`).findIndex(unit => unit.classList.contains('lit'));
    return {fixture, host, click, all, lit};
  }

  it('lights a clicked sentence and its counterpart, from either side, and puts it out again', () => {
    const {click, all, lit} = setup();
    click(all('.demo-source .unit')[3].querySelector('[role="button"]')!);
    expect([lit('.demo-source'), lit('.demo-companion')]).toEqual([3, 3]);
    click(all('.demo-companion .unit')[0]);
    expect([lit('.demo-source'), lit('.demo-companion')]).toEqual([0, 0]);
    click(all('.demo-companion .unit')[0]);
    expect([lit('.demo-source'), lit('.demo-companion')]).toEqual([-1, -1]);
  });

  it('reaches a sentence by keyboard', () => {
    const {fixture, all, lit} = setup();
    all('.demo-source [role="button"][tabindex="0"]')[4].dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    fixture.detectChanges();
    expect(lit('.demo-source')).toBe(4);
  });

  it('switches between the three reading modes', () => {
    const {host, click, all} = setup();
    const mode = () => host.querySelector('.reader-demo')?.getAttribute('data-mode');
    expect(mode()).toBe('side');
    click(all('.demo-modes button')[1]);
    expect(mode()).toBe('demand');
    expect(getComputedStyle(all('.under')[1]).display).toBe('block');
    expect(getComputedStyle(all('.under')[2]).display).toBe('none');
    click(all('.demo-modes button')[2]);
    expect(mode()).toBe('inline');
  });

  it('shows a character’s note without changing the lit sentence', () => {
    const {host, click, all, lit} = setup();
    click(all('.person')[1]);
    expect(host.querySelector('.demo-note')?.textContent).toContain('The chemistry professor');
    expect(lit('.demo-source')).toBe(1);
  });

  it('starts on demand on a narrow screen', () => {
    const {host} = setup(true);
    expect(host.querySelector('.reader-demo')?.getAttribute('data-mode')).toBe('demand');
  });
});
