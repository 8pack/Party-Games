/** Keeps the screen on, where the browser allows it. Returns a function that stops. */
export function stayLit(): () => void {
	if (!('wakeLock' in navigator)) return () => {};
	let lock: WakeLockSentinel | undefined;
	let over = false;
	const hold = async () => {
		if (document.hidden || over) return;
		lock = await navigator.wakeLock.request('screen').catch(() => undefined);
		if (over) void lock?.release();
	};
	void hold();
	document.addEventListener('visibilitychange', hold);
	return () => {
		over = true;
		document.removeEventListener('visibilitychange', hold);
		void lock?.release();
	};
}
