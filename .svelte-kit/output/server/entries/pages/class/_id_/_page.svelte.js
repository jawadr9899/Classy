import { a as ensure_array_like, d as escape_html, i as derived, l as attr, n as attributes, s as stringify } from "../../../../chunks/server.js";
import { t as page } from "../../../../chunks/state.js";
import { n as FileRow, t as shortDate } from "../../../../chunks/format.js";
import { t as app } from "../../../../chunks/app.svelte.js";
import { n as Icon, t as downloads } from "../../../../chunks/downloads.svelte.js";
// src/lib/components/ProgressButton.svelte
function ProgressButton($$renderer, $$props) {
	let { progress = null, busy = false, minFill = .04, disabled = false, class: className = "", children, $$slots, $$events, ...rest } = $$props;
	const clamped = derived(() => Math.min(1, Math.max(0, progress ?? 0)));
	const level = derived(() => progress == null ? 0 : busy ? Math.max(clamped(), minFill) : clamped());
	const percent = derived(() => Math.round(clamped() * 100));
	$$renderer.push(`<button${attributes({
		...rest,
		class: `progress-btn ${stringify(className)}`,
		disabled: disabled || busy,
		"aria-busy": busy,
		"data-filling": progress != null ? "" : void 0
	}, "svelte-1891dh1", void 0, { "--progress": level() })}><span class="water svelte-1891dh1" aria-hidden="true"><span class="level svelte-1891dh1"><span class="wave svelte-1891dh1"></span></span></span> `);
	children?.($$renderer, percent());
	$$renderer.push(`<!----></button>`);
}
// src/routes/class/[id]/+page.svelte
function _page($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		async function downloadAll() {
			try {
				await Promise.all([downloads.downloadZip(files(), course()?.name ?? "Classy"), new Promise((done) => setTimeout(done, 500))]);
			} finally {}
		}
		const course = derived(() => app.courses.find((c) => c.id === page.params.id));
		let text = "";
		const words = derived(() => text.trim().toLowerCase().split(/\s+/).filter(Boolean));
		const files = derived(() => app.materials.filter((m) => m.courseId === page.params.id).filter((m) => {
			const text = `${m.title} ${m.topic} ${m.type}`.toLowerCase();
			return words().every((word) => text.includes(word));
		}).sort((a, b) => b.updated.localeCompare(a.updated)));
		const teacherFiles = derived(() => files().filter((m) => m.owner === "teacher"));
		const myFiles = derived(() => files().filter((m) => m.owner === "me"));
		function byTopic(list) {
			const groups = /* @__PURE__ */ new Map();
			for (const file of list) groups.set(file.topic, [...groups.get(file.topic) ?? [], file]);
			return [...groups];
		}
		if (course()) {
			$$renderer.push("<!--[0-->");
			function column($$renderer, title, list) {
				$$renderer.push(`<section><h2>${escape_html(title)} <span class="meta">${escape_html(list.length)}</span></h2> <div class="scroll">`);
				const each_array = ensure_array_like(byTopic(list));
				if (each_array.length !== 0) {
					$$renderer.push("<!--[-->");
					for (let i = 0, $$length = each_array.length; i < $$length; i++) {
						let [topic, items] = each_array[i];
						$$renderer.push(`<!--[-->`);
						const each_array_1 = ensure_array_like(items);
						for (let $$index = 0, $$length = each_array_1.length; $$index < $$length; $$index++) {
							let file = each_array_1[$$index];
							FileRow($$renderer, {
								title: file.title,
								meta: `${stringify(file.type)} · ${stringify(shortDate(file.updated))}`,
								onDownload: () => downloads.download([file])
							});
						}
						$$renderer.push(`<!--]-->`);
					}
				} else $$renderer.push(`<!--[!--><p class="sub">${escape_html(words().length > 0 ? "No matches." : "Nothing here yet.")}</p>`);
				$$renderer.push(`<!--]--></div></section>`);
			}
			$$renderer.push(`<div class="class-page"><a class="back" href="#/">← All classes</a> <div class="head"><div><h1>${escape_html(course().name)}</h1> <p class="sub">${escape_html(course().section)} · ${escape_html(course().teacher)}</p></div> `);
			ProgressButton($$renderer, {
				class: "pill fx",
				busy: downloads.busy,
				progress: downloads.busy ? downloads.progress.done / downloads.progress.total : null,
				onclick: downloadAll,
				children: ($$renderer) => {
					Icon($$renderer, { name: downloads.busy ? "refresh" : "download" });
					$$renderer.push(`<!----> Download all`);
				},
				$$slots: { default: true }
			});
			$$renderer.push(`<!----></div> <div class="class-search search big"><input type="search"${attr("value", text)}${attr("placeholder", `Search in ${stringify(course().name)}`)} aria-label="Search this class"/></div> `);
			if (downloads.error) $$renderer.push(`<!--[0--><p class="err" role="alert">${escape_html(downloads.error)}</p>`);
			else $$renderer.push("<!--[-1-->");
			$$renderer.push(`<!--]--> <div class="columns">`);
			column($$renderer, "Teacher's Materials", teacherFiles());
			$$renderer.push(`<!----> `);
			column($$renderer, "My Materials", myFiles());
			$$renderer.push(`<!----></div></div>`);
		} else $$renderer.push(`<!--[-1--><p class="sub">This class isn't in your Classroom anymore.</p>`);
		$$renderer.push(`<!--]-->`);
	});
}
export { _page as default };

//# sourceMappingURL=_page.svelte.js.map