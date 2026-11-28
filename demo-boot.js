// Demo build: outside Telegram there is no user, so the page pretends to be a guest.
// Runs before telegram-web-app.js, which reads the user from the URL hash.
(function () {
  if (/tgWebAppData=/.test(location.hash)) return;
  var user = { id: 1, first_name: 'Гость', username: '' };
  var data = 'user=' + encodeURIComponent(JSON.stringify(user)) + '&auth_date=' + Math.floor(Date.now() / 1000) + '&hash=demo';
  history.replaceState(null, '', location.pathname + location.search + '#tgWebAppData=' + encodeURIComponent(data) + '&tgWebAppVersion=6.0&tgWebAppPlatform=unknown');
})();
