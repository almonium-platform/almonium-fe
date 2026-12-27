export const environment = {
  production: true,
  apiUrl: 'https://api.almonium.com',
  coverApiUrl: 'https://api.almonium.com',
  feUrl: 'https://almonium.com',
  // The extension's page in the Chrome Web Store. While it is empty the site does not mention the extension.
  // The backend's dictionary pages take the same address from app.chrome-store-url.
  chromeStoreUrl: '',
  googleClientId: '33380019461-l4hq3eto00vvvgprtadahm5o2tqj65ti.apps.googleusercontent.com',
  streamChatApiKey: "gu8cqhq9nfsf",
  googleAnalyticsId: 'G-726SZFQZWB',
  // PostHog product analytics. The project key is public; it ships in the bundle.
  posthog: {
    key: 'phc_pLUMAC6rgmC2NMSSuP8LYRBYkrTi2B6ij2rk4zmagNa3',
    host: 'https://eu.i.posthog.com',
  },
  firebaseConfig: {
    apiKey: "AIzaSyCotfh0KzDpP3HniEfxyxoAw9HUFAA8gFs",
    authDomain: "almonium.firebaseapp.com",
    projectId: "almonium",
    messagingSenderId: "33380019461",
    appId: "1:33380019461:web:6b4381869fdf5ec21ddb6c",
    measurementId: "G-6XKWX9LS25",
    vapidKey: "BEcIhy1X9dIzq-gFN6rkvSH_5eLVXbIagp7-xtoWYuNgT9pIv0p45eBa4O0PGIzkk_8wv0Hi5vkbY_4T5DeiOnQ",
  },
};
