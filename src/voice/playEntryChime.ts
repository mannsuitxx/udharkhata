export function playEntryChime(): Promise<void> {
  if (typeof Audio === 'undefined') return Promise.resolve();

  const audio = new Audio('/audio/applepay.mp3');
  audio.preload = 'auto';
  audio.volume = 0.7;

  return new Promise((resolve) => {
    const finish = () => {
      audio.removeEventListener('ended', finish);
      audio.removeEventListener('error', onError);
      resolve();
    };
    const onError = () => {
      console.warn('[Audio] Entry confirmation sound could not be played.');
      finish();
    };

    audio.addEventListener('ended', finish, { once: true });
    audio.addEventListener('error', onError, { once: true });
    void audio.play().catch((error: unknown) => {
      console.warn('[Audio] Entry confirmation sound could not be played:', error);
      finish();
    });
  });
}
