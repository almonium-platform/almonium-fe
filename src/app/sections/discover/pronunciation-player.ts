import {DestroyRef, Injectable, inject, signal} from '@angular/core';
import {AppConstants} from '../../app.constants';
import {DiscoverPronunciation} from './discover.service';
import {speakerKey} from './pronunciation-table';

/** A second click on a speaker while it plays replays at this rate (design 5a). */
const SLOW_RATE = 0.6;

// One player per word card or Discover page, shared by all its speakers.
@Injectable()
export class PronunciationPlayer {
  readonly playing = signal<string | null>(null);
  readonly slow = signal(false);
  readonly audioError = signal('');
  private playToken = 0;
  private audio: HTMLAudioElement | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  listen(pronunciation: DiscoverPronunciation, word: string, slow = false): void {
    this.play(speakerKey(pronunciation), pronunciation.form ?? (pronunciation.matchesContext ? '' : word), pronunciation.variety, pronunciation.clipUrl, slow);
  }

  /**
   * Plays one speaker. A second click while it plays replays it at 0.6×, and a third click while the slow replay plays
   * stops it; the clip is tried first and synthesis in the variety's voice takes over when there is no clip or it will
   * not play.
   */
  play(key: string, text: string, variety: string, clipUrl: string | null, forceSlow = false): void {
    const again = this.playing() === key;
    if (again && this.slow() && !forceSlow) {
      this.stop();
      return;
    }
    const slow = forceSlow || again;
    this.stop();
    const token = this.playToken;
    this.playing.set(key);
    this.slow.set(slow);
    this.audioError.set('');
    const done = () => {
      if (this.playToken !== token) return;
      this.playing.set(null);
      this.slow.set(false);
    };
    const synthesise = () => {
      const synthesis = typeof window === 'undefined' ? undefined : window.speechSynthesis;
      if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined' || !text) {
        this.audioError.set($localize`The clip could not be played. Please try again.`);
        done();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = variety;
      utterance.rate = slow ? SLOW_RATE : 1;
      // Chrome's network voices start late, and cancel() can miss a line still waiting to start: a line that starts
      // after a newer click silences itself, so it never speaks over the clip that click plays.
      utterance.onstart = () => {
        if (this.playToken !== token) synthesis.cancel();
      };
      utterance.onend = done;
      utterance.onerror = done;
      synthesis.speak(utterance);
    };
    if (!clipUrl) {
      synthesise();
      return;
    }
    const audio = this.audio = new Audio(`${AppConstants.API_URL}${clipUrl}`);
    audio.playbackRate = slow ? SLOW_RATE : 1;
    audio.onended = done;
    // An AbortError says the play was interrupted, not that the clip cannot play: a browser extension that re-plays
    // media (Plasma Browser Integration) aborts our call while the clip plays on, so synthesis would speak over it.
    audio.play().catch((error: unknown) => {
      if (this.playToken === token && !(error instanceof DOMException && error.name === 'AbortError')) synthesise();
    });
  }

  stop(): void {
    this.playToken++;
    this.audioError.set('');
    if (!this.playing() && !this.audio) return;
    this.playing.set(null);
    this.slow.set(false);
    this.audio?.pause();
    this.audio = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // No synthesis in this browser: nothing is speaking.
    }
  }
}
