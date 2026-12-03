// Runs in the page's main world, where Chess.com exposes the signed-in user on
// window.context. The isolated content script reads it back from <html>.
(() => {
  const user = window.context?.user;

  if (user?.id && typeof user.username === "string" && user.username) {
    document.documentElement.dataset.noTiltChessUser = user.username;
  }
})();
