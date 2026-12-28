import {ChangeDetectionStrategy, Component, computed, inject, input} from '@angular/core';
import {PronunciationPlayer} from './pronunciation-player';
import {PronunciationReading} from './pronunciation-table';

@Component({
  selector: 'app-pronunciation-speaker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './speaker.less',
  styles: [':host { display: contents; }'],
  template: `
    @let voice = this.voice();
    @let pronunciation = voice.pronunciation;
    <button type="button" class="speaker" [class.on]="player.playing() === voice.key" [disabled]="!voice.playable"
            [attr.title]="voice.playable ? null : noRecordingTitle"
            (click)="player.listen(pronunciation, word())" [attr.aria-label]="listenLabel()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
           stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg>
    </button>
    @if (player.playing() === voice.key && player.slow()) { <span i18n class="slow">slow</span> }
    @if (pronunciation.clipStatus === 'unverified') {
      <small i18n class="unverified" [title]="unverifiedClipTitle">unverified</small>
    }
  `,
})
export class PronunciationSpeakerComponent {
  readonly voice = input.required<PronunciationReading>();
  readonly label = input.required<string>();
  readonly word = input.required<string>();
  protected readonly player = inject(PronunciationPlayer);
  protected readonly noRecordingTitle = $localize`No recording yet`;
  protected readonly unverifiedClipTitle = $localize`The machine check did not confirm that this clip says the word.`;

  protected readonly listenLabel = computed(() => {
    const form = this.voice().pronunciation.form;
    return form ? $localize`Play ${form}:form: in ${this.label()}:variety:`
      : $localize`Play the ${this.label()}:variety: pronunciation`;
  });
}
