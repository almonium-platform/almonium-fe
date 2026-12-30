import {TestBed} from '@angular/core/testing';
import {LandingContextComponent} from './landing-context.component';

describe('LandingContextComponent', () => {
  function setup() {
    TestBed.configureTestingModule({imports: [LandingContextComponent]});
    const fixture = TestBed.createComponent(LandingContextComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const words = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.context-sentence button'));
    const click = (element: HTMLElement) => {
      element.click();
      fixture.detectChanges();
    };
    const tap = (text: string) => click(words().find(word => word.textContent === text)!);
    const lit = () => words().filter(word => word.classList.contains('joined')).map(word => word.textContent);
    const answer = (side: string) => host.querySelector(`.answer.${side}`)?.textContent ?? null;
    return {host, words, click, tap, lit, answer};
  }

  it('opens on the phrasal verb in the introduction and compares both readings of the idiom', () => {
    const {host, lit, answer, click} = setup();
    expect(host.querySelector('.context-sentence')?.textContent).toBe('She turned the job down.');
    expect(lit()).toEqual(['turned', 'down']);
    expect(host.querySelector('.tapped')?.textContent).toBe('down');
    expect(answer('here')).toContain('to refuse an offer');
    click(host.querySelector<HTMLButtonElement>('.context-picker button')!);
    expect(host.querySelector('.context-sentence')?.textContent).toBe('She took everything he did for granted.');
    expect(lit()).toEqual(['took', 'for', 'granted']);
    expect(host.querySelector('.tapped')?.textContent).toBe('granted');
    expect(answer('alone')).toContain('used to accept that something is true');
    expect(answer('here')).toContain('take for granted');
    expect(host.querySelector('.pieces')?.textContent).toBe('took … for granted');
  });

  it('answers for the piece that was tapped, and keeps the expression', () => {
    const {host, click, tap, lit, answer} = setup();
    click(host.querySelector<HTMLButtonElement>('.context-picker button')!);
    tap('took');
    expect(lit()).toEqual(['took', 'for', 'granted']);
    expect(answer('alone')).toContain('to reach out and get hold of something');
    expect(answer('here')).toContain('to fail to value someone or something');
  });

  it('shows one answer for a word that stands by itself', () => {
    const {host, tap, lit, answer, click} = setup();
    click(host.querySelector<HTMLButtonElement>('.context-picker button')!);
    tap('did');
    expect(lit()).toEqual(['did']);
    expect(answer('alone')).toBeNull();
    expect(answer('here')).toContain('to carry out an action');
    expect(host.querySelector('.pieces')).toBeNull();
  });

  it('joins the two halves of a German verb and translates it', () => {
    const {host, click, lit, answer} = setup();
    click(host.querySelectorAll<HTMLButtonElement>('.context-picker button')[2]);
    expect(host.querySelector('.context-sentence')?.getAttribute('lang')).toBe('de');
    expect(lit()).toEqual(['hörte', 'auf']);
    expect(host.querySelector('.pieces')?.textContent).toBe('hörte … auf');
    expect(answer('alone')).toContain('on');
    expect(answer('here')).toContain('aufhören');
    expect(answer('here')).toContain('stop, end');
  });

  it('starts every sentence on a piece of its expression', () => {
    const {host, click, lit} = setup();
    const expected = [['took', 'for', 'granted'], ['turned', 'down'], ['hörte', 'auf']];
    host.querySelectorAll<HTMLButtonElement>('.context-picker button').forEach((button, at) => {
      click(button);
      expect(lit()).toEqual(expected[at]);
      expect(host.querySelector('.answer.alone')).not.toBeNull();
    });
  });
});
