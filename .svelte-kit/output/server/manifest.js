export const manifest = (() => {
function __memo(fn) {
	let value;
	return () => value ??= (value = fn());
}

return {
	app_dir: "app",
	app_path: "app",
	assets: new Set([]),
	mime_types: {},
	client: {start:"app/immutable/entry/start.Cu9FIfKw.js",app:"app/immutable/entry/app.W1u6T-H4.js",imports:["app/immutable/entry/start.Cu9FIfKw.js","app/immutable/entry/payload.DSmR2FwN.js","app/immutable/chunks/R788qrqa.js","app/immutable/chunks/D41XHRPh.js","app/immutable/chunks/B4QAkkF4.js","app/immutable/chunks/BduvekKb.js","app/immutable/entry/app.W1u6T-H4.js"],stylesheets:[],fonts:[],uses_env_dynamic_public:false},
	
	nodes: [
		__memo(() => import('./nodes/0.js')),
		__memo(() => import('./nodes/1.js')),
		__memo(() => import('./nodes/2.js')),
		__memo(() => import('./nodes/3.js')),
		__memo(() => import('./nodes/4.js'))
	],
	remotes: {
		
	},
	routes: [
		{
			id: "/",
			pattern: /^\/$/,
			params: [],
			page: { layouts: [0,], errors: [1,], leaf: 2 },
			endpoint: null
		},
		{
			id: "/class/[id]",
			pattern: /^\/class\/([^/]+?)\/?$/,
			params: [{"name":"id","optional":false,"rest":false,"chained":false}],
			page: { layouts: [0,], errors: [1,], leaf: 3 },
			endpoint: null
		},
		{
			id: "/downloads",
			pattern: /^\/downloads\/?$/,
			params: [],
			page: { layouts: [0,], errors: [1,], leaf: 4 },
			endpoint: null
		}
	],
	prerendered_routes: new Set([]),
	matchers: async () => {
		return {};
	},
	server_assets: {}
}
})();
