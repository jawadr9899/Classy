import { a as ensure_array_like, d as escape_html, l as attr, s as stringify } from "../../chunks/server.js";
import { t as app } from "../../chunks/app.svelte.js";
// src/routes/+page.svelte
function _page($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		$$renderer.push(`<h1>Your classes</h1> <p class="sub">${escape_html(app.courses.length)} active</p> <div class="grid"><!--[-->`);
		const each_array = ensure_array_like(app.courses);
		for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
			let course = each_array[$$index];
			$$renderer.push(`<a class="card fx"${attr("href", `#/class/${stringify(course.id)}`)}><span class="code">${escape_html(course.section)}</span> <span class="cn">${escape_html(course.name)}</span> <span class="meta">${escape_html(course.teacher)}</span></a>`);
		}
		$$renderer.push(`<!--]--></div>`);
	});
}
export { _page as default };

//# sourceMappingURL=_page.svelte.js.map