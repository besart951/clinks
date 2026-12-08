/** Google Maps search for an address or place, e.g. «Kirchenfeldstrasse 41, Biel/Bienne». */
export function mapsUrl(place: string): string {
	return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.trim())}`;
}

/** Directions to a place: on a phone Google Maps opens with the route from where one stands. */
export function directionsUrl(place: string): string {
	return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place.trim())}`;
}
