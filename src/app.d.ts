declare global {
	namespace App {
		interface Locals {
			/** Hash of this device's cookie. The raw cookie value is never stored. */
			device: string;
		}
	}
}

export {};
