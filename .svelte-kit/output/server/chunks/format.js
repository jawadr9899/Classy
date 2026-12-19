import { d as escape_html, l as attr, s as stringify, t as attr_class } from "./server.js";
import { n as Icon } from "./downloads.svelte.js";
// src/lib/components/FileRow.svelte
function FileRow($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		let { title, meta, onDownload } = $$props;
		let busy = false;
		$$renderer.push(`<div class="row"><div class="rt">${escape_html(title)} <div class="meta">${escape_html(meta)}</div></div> `);
		if (onDownload) {
			$$renderer.push(`<!--[0--><button${attr_class("dl fx", void 0, { "spin": busy })}${attr("disabled", busy, true)}${attr("aria-label", `Download ${stringify(title)}`)}>`);
			Icon($$renderer, { name: "download" });
			$$renderer.push(`<!----></button>`);
		} else $$renderer.push("<!--[-1-->");
		$$renderer.push(`<!--]--></div>`);
	});
}
// src/lib/format.ts
function shortDate(input) {
	const date = input instanceof Date ? input : new Date(input);
	if (Number.isNaN(date.getTime())) return "";
	const sameYear = date.getFullYear() === (/* @__PURE__ */ new Date()).getFullYear();
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		...sameYear ? {} : { year: "numeric" }
	});
}
export { FileRow as n, shortDate as t };

//# sourceMappingURL=format.js.map