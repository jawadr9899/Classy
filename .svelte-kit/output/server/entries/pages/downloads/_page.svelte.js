import { a as ensure_array_like, s as stringify } from "../../../chunks/server.js";
import { n as FileRow, t as shortDate } from "../../../chunks/format.js";
import { t as downloads } from "../../../chunks/downloads.svelte.js";
// src/routes/downloads/+page.svelte
function _page($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		$$renderer.push(`<h1>Downloads</h1> <p class="sub">Files you saved with Classy</p> `);
		const each_array = ensure_array_like(downloads.history);
		if (each_array.length !== 0) {
			$$renderer.push("<!--[-->");
			for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
				let item = each_array[$$index];
				FileRow($$renderer, {
					title: item.title,
					meta: `${stringify(item.course)} · ${stringify(shortDate(item.at))}`
				});
			}
		} else $$renderer.push(`<!--[!--><p class="sub">Nothing downloaded yet.</p>`);
		$$renderer.push(`<!--]-->`);
	});
}
export { _page as default };

//# sourceMappingURL=_page.svelte.js.map