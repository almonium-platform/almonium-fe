import { Component, OnDestroy, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import {NavbarComponent} from "../navbar/navbar.component";
import {NavbarPublicComponent} from "../navbar-public/navbar-public.component";

import {NavigationEnd, Router} from "@angular/router";
import {Subject, takeUntil} from "rxjs";
import {UserInfo} from "../../../models/userinfo.model";
import {UserInfoService} from "../../../services/user-info.service";

@Component({
  selector: 'app-navbar-wrapper',
  imports: [
    NavbarComponent,
    NavbarPublicComponent
  ],
  templateUrl: './navbar-wrapper.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './navbar-wrapper.component.less'
})
export class NavbarWrapperComponent implements OnInit, OnDestroy {
  private userInfoService = inject(UserInfoService);
  private router = inject(Router);

  private readonly destroy$ = new Subject<void>();
  protected userInfo: UserInfo | null = null;
  // The bar mounts after the first navigation has ended, so it starts from the address already there.
  protected currentRoute = this.router.url;
  protected isAuthenticated = false;

  constructor() {
    this.router.events.pipe(takeUntil(this.destroy$)).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.currentRoute = event.urlAfterRedirects;
      }
    });
  }

  ngOnInit(): void {
    this.userInfoService.userInfo$.pipe(takeUntil(this.destroy$)).subscribe(userInfo => {
      if (!userInfo) {
        this.isAuthenticated = false;
        return;
      }
      this.userInfo = userInfo;
      this.isAuthenticated = true;
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
