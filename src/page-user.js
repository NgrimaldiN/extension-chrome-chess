// Runs inside the page itself: only there is Chess.com's window.context visible.
{
  const user = window.context?.user;
  if (user?.id && user.username) {
    document.documentElement.dataset.noTiltChessUser = user.username;
  }
}
