/** Copies text, and says whether it worked. */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		// Browsers only offer the clipboard over https or on localhost. The older way still works
		// when a phone opens the copy running on your computer.
	}
	const focused = document.activeElement;
	const box = document.createElement('textarea');
	box.value = text;
	box.readOnly = true;
	box.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
	document.body.append(box);
	box.select();
	const copied = document.execCommand('copy');
	box.remove();
	if (focused instanceof HTMLElement) focused.focus();
	return copied;
}
