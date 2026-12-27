import {environment} from '../../environments/environment';

/** The production app's store pages. The App Store id is not issued yet, so iOS opens a store search for now. */
export const APP_STORE_URL = 'https://apps.apple.com/search?term=Almonium';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.almonium.mobile';
/** The browser extension's page, or an empty string until the store has published it. */
export const CHROME_STORE_URL = environment.chromeStoreUrl;
