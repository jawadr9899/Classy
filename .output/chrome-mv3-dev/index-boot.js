{
					__sveltekit_10q6dsu = {
						base: new URL('.', location).pathname.slice(0, -1),
						version: "1797675635601"
					};

					const element = document.currentScript.parentElement;

					import("/app/immutable/entry/start.Cu9FIfKw.js").then(async (kit) => {
						kit.init(__sveltekit_10q6dsu);
						const app = await import("/app/immutable/entry/app.W1u6T-H4.js");
						kit.start(app, element);
					});
				}