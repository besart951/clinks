interface Press {
	detail: number;
	pointerType?: string;
}

/** WebKit can send a mouse click after a touch pointerdown. Keep the source of the gesture until the next press. */
export class GridPress {
	touched = false;

	source(event: MouseEvent): Press {
		return this.touched ? { detail: event.detail, pointerType: 'touch' } : event;
	}

	/** Remembers whether the last press came from a finger. For `{@attach}` on the frame. */
	watch(frame: HTMLElement) {
		const onPointer = (event: PointerEvent) => (this.touched = event.pointerType === 'touch');
		const onKey = () => (this.touched = false);
		frame.addEventListener('pointerdown', onPointer, { capture: true });
		frame.addEventListener('keydown', onKey, { capture: true });
		return () => {
			frame.removeEventListener('pointerdown', onPointer, { capture: true });
			frame.removeEventListener('keydown', onKey, { capture: true });
		};
	}
}

/**
 * What a click in a calendar grid does, the same in every calendar view. A click marks an appointment and a
 * double click opens it, so pointing at one never covers the plan with a panel. A key press (Enter or Space)
 * opens it, since a keyboard has no double click. A finger cannot double tap reliably, so on a touch screen
 * the first tap marks and a tap on the marked appointment opens it; a grid that can show its summary in a sheet
 * (`peeks`) shows that instead, as a finger cannot hover for the card.
 */
export function appointmentPress(event: Press, marked: boolean, peeks = false): 'mark' | 'open' | 'peek' {
	if (event.detail === 0 || event.detail >= 2) return 'open';
	if (!isTouch(event)) return 'mark';
	return peeks ? 'peek' : marked ? 'open' : 'mark';
}

/**
 * A click on free time: while an appointment is marked, the first click only clears the mark. A double
 * click creates an appointment there, and on a touch screen a single tap does.
 */
export function slotPress(event: Press, marked: boolean): 'clear' | 'create' | 'none' {
	if (event.detail >= 2) return 'create';
	if (marked) return 'clear';
	return isTouch(event) ? 'create' : 'none';
}

function isTouch(event: Press) {
	return event.pointerType === 'touch';
}
