export const environment = {
  production: false,
  apiUrl: 'http://localhost:9998',
  coverApiUrl: 'https://api.almonium.com',
  feUrl: 'http://localhost:9999',
  showExtensionInDiscover: true,
  // Chrome assigns this ID to the local dist/almonium-chrome folder by its absolute path.
  unpackedExtensionId: 'hoanofjidbjejbbfgdhebgknklmddjod',
  googleClientId: '33380019461-l4hq3eto00vvvgprtadahm5o2tqj65ti.apps.googleusercontent.com',
  streamChatApiKey: "zjh3fpuaexy2",
  googleAnalyticsId: 'G-726SZFQZWB',
  // PostHog product analytics. Empty: local dev sends nothing.
  posthog: {
    key: '',
    host: 'https://eu.i.posthog.com',
  },
  firebaseConfig: {
    apiKey: "AIzaSyCQbbBZzwOcG5p91bldcsL4hQCPbK9ywUo",
    authDomain: "almonium-dev.firebaseapp.com",
    projectId: "almonium-dev",
    messagingSenderId: "767352091621",
    appId: "1:767352091621:web:47c3b5263f23267a01b50c",
    measurementId: "G-ZJJGR3F5LX",
    vapidKey: "BKtja_h9yW8EAPgo14Mevtrt4optA8lczR9GixYnrjDgZeyavaV0p6b5yjeWUcUsWB4GzqHzRRG8gq4dKnz108Q",
  },
};
