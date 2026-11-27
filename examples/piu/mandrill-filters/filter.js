export default function applyFilter(source, destination, mode) {
	return native("xs_mandrill_filter").call(null, source, destination, mode);
}

export function profileFilter(source, destination, mode, measurements) {
	return native("xs_mandrill_profile").call(null, source, destination, mode, measurements);
}
