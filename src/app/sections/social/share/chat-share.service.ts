import {ApplicationRef, Injectable, createComponent, inject} from '@angular/core';
import {environment} from '../../../../environments/environment';
import {chatEmbed} from '../chat-embed';

@Injectable({providedIn: 'root'})
export class ChatShareService {
  private readonly app = inject(ApplicationRef);
  private openSheet = false;

  async open(path: string): Promise<void> {
    if (this.openSheet) return;
    const site = environment.feUrl;
    const link = chatEmbed(path.startsWith('/') ? site + path : path, site);
    if (!link) return;
    this.openSheet = true;
    try {
      const {ChatShareComponent} = await import('./chat-share.component');
      const ref = createComponent(ChatShareComponent, {environmentInjector: this.app.injector});
      ref.setInput('link', link);
      const element = ref.location.nativeElement as HTMLElement;
      ref.instance.dismiss.subscribe(() => {
        this.app.detachView(ref.hostView);
        ref.destroy();
        element.remove();
        this.openSheet = false;
      });
      document.body.appendChild(element);
      this.app.attachView(ref.hostView);
      ref.changeDetectorRef.detectChanges();
    } catch (error) {
      this.openSheet = false;
      throw error;
    }
  }
}
