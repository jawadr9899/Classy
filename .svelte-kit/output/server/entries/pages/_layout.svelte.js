import { a as ensure_array_like, d as escape_html, l as attr, r as bind_props, s as stringify, t as attr_class } from "../../chunks/server.js";
import { t as page } from "../../chunks/state.js";
import { t as app } from "../../chunks/app.svelte.js";
import { n as Icon } from "../../chunks/downloads.svelte.js";
// src/lib/components/Login.svelte
function Login($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		$$renderer.push(`<div class="login"><form><div class="brand">Classy</div> <p class="sub">Sign in with your student Google account to see your classes.</p> <div class="search"><input type="email"${attr("value", "")} required="" autocomplete="email" placeholder="you@school.edu" aria-label="Student email"/></div> <button class="pill fx" type="submit">Continue with Google</button></form></div>`);
	});
}
// src/lib/components/TopBar.svelte
function TopBar($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		const tabs = [{
			label: "My Classes",
			icon: "courses",
			href: "#/",
			routes: ["/", "/class/[id]"]
		}, {
			label: "Downloads",
			icon: "download",
			href: "#/downloads",
			routes: ["/downloads"]
		}];
		$$renderer.push(`<header class="top"><img src="/logo.png" alt="Classy mascot" class="brand-logo svelte-yic9pk"/> <div class="menu svelte-yic9pk"><nav class="nav"><!--[-->`);
		const each_array = ensure_array_like(tabs);
		for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
			let tab = each_array[$$index];
			$$renderer.push(`<a${attr("href", tab.href)}${attr_class("", void 0, { "on": tab.routes.includes(page.route.id ?? "") })}>`);
			Icon($$renderer, { name: tab.icon });
			$$renderer.push(`<!---->${escape_html(tab.label)}</a>`);
		}
		$$renderer.push(`<!--]--></nav> <button${attr_class("icon fx", void 0, { "spin": app.busy })}${attr("disabled", app.busy, true)} aria-label="Refresh from Classroom" title="Refresh from Classroom">`);
		Icon($$renderer, { name: "refresh" });
		$$renderer.push(`<!----></button> <button class="icon fx" aria-label="Sign out"${attr("title", `Sign out ${stringify(app.email)}`)}>`);
		Icon($$renderer, { name: "logout" });
		$$renderer.push(`<!----></button></div></header>`);
	});
}
// src/routes/+layout.svelte
function _layout($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		let { children } = $$props;
		const ssr = false;
		const prerender = false;
		if (!app.ready) $$renderer.push("<!--[0-->");
		else if (!app.signedIn) {
			$$renderer.push("<!--[1-->");
			Login($$renderer, {});
		} else {
			$$renderer.push("<!--[-1-->");
			TopBar($$renderer, {});
			$$renderer.push(`<!----> <main class="main">`);
			if (app.snapshot) {
				$$renderer.push("<!--[0-->");
				children($$renderer);
				$$renderer.push(`<!---->`);
			} else $$renderer.push(`<!--[-1--><p class="center">${escape_html(app.error || app.loading)}</p>`);
			$$renderer.push(`<!--]--></main>`);
		}
		$$renderer.push(`<!--]-->`);
		bind_props($$props, {
			ssr,
			prerender
		});
	});
}
export { _layout as default };

//# sourceMappingURL=_layout.svelte.js.map