{
					__sveltekit_xb6xco = {
						base: new URL('.', location).pathname.slice(0, -1),
						version: "1797676276054"
					};

					const element = document.currentScript.parentElement;

					import("/app/immutable/entry/start.Cu9FIfKw.js").then(async (kit) => {
						kit.init(__sveltekit_xb6xco);
						const app = await import("/app/immutable/entry/app.W1u6T-H4.js");
						kit.start(app, element);
					});
				}