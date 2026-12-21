// \0rolldown/runtime.js
var e = (e, t) => () => (t || (e((t = { exports: {} }).exports, t, t.exports), e = null), t.exports), t = /* @__PURE__ */ e(((e) => {
	var t = Symbol.for("react.transitional.element"), n = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), a = Symbol.for("react.profiler"), o = Symbol.for("react.consumer"), s = Symbol.for("react.context"), c = Symbol.for("react.forward_ref"), l = Symbol.for("react.suspense"), u = Symbol.for("react.memo"), d = Symbol.for("react.lazy"), f = Symbol.for("react.activity"), p = Symbol.for("react.view_transition"), m = Symbol.iterator;
	function h(e) {
		return typeof e != "object" || !e ? null : (e = m && e[m] || e["@@iterator"], typeof e == "function" ? e : null);
	}
	var g = {
		isMounted: function() {
			return !1;
		},
		enqueueForceUpdate: function() {},
		enqueueReplaceState: function() {},
		enqueueSetState: function() {}
	}, _ = Object.assign, v = {};
	function y(e, t, n) {
		this.props = e, this.context = t, this.refs = v, this.updater = n || g;
	}
	y.prototype.isReactComponent = {}, y.prototype.setState = function(e, t) {
		if (typeof e != "object" && typeof e != "function" && e != null) throw Error("takes an object of state variables to update or a function which returns an object of state variables.");
		this.updater.enqueueSetState(this, e, t, "setState");
	}, y.prototype.forceUpdate = function(e) {
		this.updater.enqueueForceUpdate(this, e, "forceUpdate");
	};
	function b() {}
	b.prototype = y.prototype;
	function x(e, t, n) {
		this.props = e, this.context = t, this.refs = v, this.updater = n || g;
	}
	var S = x.prototype = new b();
	S.constructor = x, _(S, y.prototype), S.isPureReactComponent = !0;
	var C = Array.isArray;
	function w() {}
	var T = {
		H: null,
		A: null,
		T: null,
		S: null
	}, E = Object.prototype.hasOwnProperty;
	function D(e, n, r) {
		var i = r.ref;
		return {
			$$typeof: t,
			type: e,
			key: n,
			ref: i === void 0 ? null : i,
			props: r
		};
	}
	function O(e, t) {
		return D(e.type, t, e.props);
	}
	function ee(e) {
		return typeof e == "object" && !!e && e.$$typeof === t;
	}
	function te(e) {
		var t = {
			"=": "=0",
			":": "=2"
		};
		return "$" + e.replace(/[=:]/g, function(e) {
			return t[e];
		});
	}
	var ne = /\/+/g;
	function k(e, t) {
		return typeof e == "object" && e && e.key != null ? te("" + e.key) : t.toString(36);
	}
	function re(e) {
		switch (e.status) {
			case "fulfilled": return e.value;
			case "rejected": throw e.reason;
			default: switch (typeof e.status == "string" ? e.then(w, w) : (e.status = "pending", e.then(function(t) {
				e.status === "pending" && (e.status = "fulfilled", e.value = t);
			}, function(t) {
				e.status === "pending" && (e.status = "rejected", e.reason = t);
			})), e.status) {
				case "fulfilled": return e.value;
				case "rejected": throw e.reason;
			}
		}
		throw e;
	}
	function A(e, r, i, a, o) {
		var s = typeof e;
		(s === "undefined" || s === "boolean") && (e = null);
		var c = !1;
		if (e === null) c = !0;
		else switch (s) {
			case "bigint":
			case "string":
			case "number":
				c = !0;
				break;
			case "object": switch (e.$$typeof) {
				case t:
				case n:
					c = !0;
					break;
				case d: return c = e._init, A(c(e._payload), r, i, a, o);
			}
		}
		if (c) return o = o(e), c = a === "" ? "." + k(e, 0) : a, C(o) ? (i = "", c != null && (i = c.replace(ne, "$&/") + "/"), A(o, r, i, "", function(e) {
			return e;
		})) : o != null && (ee(o) && (o = O(o, i + (o.key == null || e && e.key === o.key ? "" : ("" + o.key).replace(ne, "$&/") + "/") + c)), r.push(o)), 1;
		c = 0;
		var l = a === "" ? "." : a + ":";
		if (C(e)) for (var u = 0; u < e.length; u++) a = e[u], s = l + k(a, u), c += A(a, r, i, s, o);
		else if (u = h(e), typeof u == "function") for (e = u.call(e), u = 0; !(a = e.next()).done;) a = a.value, s = l + k(a, u++), c += A(a, r, i, s, o);
		else if (s === "object") {
			if (typeof e.then == "function") return A(re(e), r, i, a, o);
			throw r = String(e), Error("Objects are not valid as a React child (found: " + (r === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : r) + "). If you meant to render a collection of children, use an array instead.");
		}
		return c;
	}
	function ie(e, t, n) {
		if (e == null) return e;
		var r = [], i = 0;
		return A(e, r, "", "", function(e) {
			return t.call(n, e, i++);
		}), r;
	}
	function ae(e) {
		if (e._status === -1) {
			var t = (0, e._result)();
			t.then(function(n) {
				(e._status === 0 || e._status === -1) && (e._status = 1, e._result = n, t.status === void 0 && (t.status = "fulfilled", t.value = n));
			}, function(n) {
				(e._status === 0 || e._status === -1) && (e._status = 2, e._result = n, t.status === void 0 && (t.status = "rejected", t.reason = n));
			}), e._status === -1 && (e._status = 0, e._result = t);
		}
		if (e._status === 1) return e._result.default;
		throw e._result;
	}
	var oe = typeof reportError == "function" ? reportError : function(e) {
		if (typeof window == "object" && typeof window.ErrorEvent == "function") {
			var t = new window.ErrorEvent("error", {
				bubbles: !0,
				cancelable: !0,
				message: typeof e == "object" && e && typeof e.message == "string" ? String(e.message) : String(e),
				error: e
			});
			if (!window.dispatchEvent(t)) return;
		} else if (typeof process == "object" && typeof process.emit == "function") {
			process.emit("uncaughtException", e);
			return;
		}
		console.error(e);
	};
	function j(e) {
		var t = T.T, n = {};
		n.types = t === null ? null : t.types, T.T = n;
		try {
			var r = e(), i = T.S;
			i !== null && i(n, r), typeof r == "object" && r && typeof r.then == "function" && r.then(w, oe);
		} catch (e) {
			oe(e);
		} finally {
			t !== null && n.types !== null && (t.types = n.types), T.T = t;
		}
	}
	function se(e) {
		var t = T.T;
		if (t !== null) {
			var n = t.types;
			n === null ? t.types = [e] : n.indexOf(e) === -1 && n.push(e);
		} else j(se.bind(null, e));
	}
	var M = {
		map: ie,
		forEach: function(e, t, n) {
			ie(e, function() {
				t.apply(this, arguments);
			}, n);
		},
		count: function(e) {
			var t = 0;
			return ie(e, function() {
				t++;
			}), t;
		},
		toArray: function(e) {
			return ie(e, function(e) {
				return e;
			}) || [];
		},
		only: function(e) {
			if (!ee(e)) throw Error("React.Children.only expected to receive a single React element child.");
			return e;
		}
	};
	e.Activity = f, e.Children = M, e.Component = y, e.Fragment = r, e.Profiler = a, e.PureComponent = x, e.StrictMode = i, e.Suspense = l, e.ViewTransition = p, e.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = T, e.__COMPILER_RUNTIME = {
		__proto__: null,
		c: function(e) {
			return T.H.useMemoCache(e);
		}
	}, e.addTransitionType = se, e.cache = function(e) {
		return function() {
			return e.apply(null, arguments);
		};
	}, e.cacheSignal = function() {
		return null;
	}, e.cloneElement = function(e, t, n) {
		if (e == null) throw Error("The argument must be a React element, but you passed " + e + ".");
		var r = _({}, e.props), i = e.key;
		if (t != null) for (a in t.key !== void 0 && (i = "" + t.key), t) !E.call(t, a) || a === "key" || a === "__self" || a === "__source" || a === "ref" && t.ref === void 0 || (r[a] = t[a]);
		var a = arguments.length - 2;
		if (a === 1) r.children = n;
		else if (1 < a) {
			for (var o = Array(a), s = 0; s < a; s++) o[s] = arguments[s + 2];
			r.children = o;
		}
		return D(e.type, i, r);
	}, e.createContext = function(e) {
		return e = {
			$$typeof: s,
			_currentValue: e,
			_currentValue2: e,
			_threadCount: 0,
			Provider: null,
			Consumer: null
		}, e.Provider = e, e.Consumer = {
			$$typeof: o,
			_context: e
		}, e;
	}, e.createElement = function(e, t, n) {
		var r, i = {}, a = null;
		if (t != null) for (r in t.key !== void 0 && (a = "" + t.key), t) E.call(t, r) && r !== "key" && r !== "__self" && r !== "__source" && (i[r] = t[r]);
		var o = arguments.length - 2;
		if (o === 1) i.children = n;
		else if (1 < o) {
			for (var s = Array(o), c = 0; c < o; c++) s[c] = arguments[c + 2];
			i.children = s;
		}
		if (e && e.defaultProps) for (r in o = e.defaultProps, o) i[r] === void 0 && (i[r] = o[r]);
		return D(e, a, i);
	}, e.createRef = function() {
		return { current: null };
	}, e.forwardRef = function(e) {
		return {
			$$typeof: c,
			render: e
		};
	}, e.isValidElement = ee, e.lazy = function(e) {
		return {
			$$typeof: d,
			_payload: {
				_status: -1,
				_result: e
			},
			_init: ae
		};
	}, e.memo = function(e, t) {
		return {
			$$typeof: u,
			type: e,
			compare: t === void 0 ? null : t
		};
	}, e.startTransition = j, e.unstable_useCacheRefresh = function() {
		return T.H.useCacheRefresh();
	}, e.use = function(e) {
		return T.H.use(e);
	}, e.useActionState = function(e, t, n) {
		return T.H.useActionState(e, t, n);
	}, e.useCallback = function(e, t) {
		return T.H.useCallback(e, t);
	}, e.useContext = function(e) {
		return T.H.useContext(e);
	}, e.useDebugValue = function() {}, e.useDeferredValue = function(e, t) {
		return T.H.useDeferredValue(e, t);
	}, e.useEffect = function(e, t) {
		return T.H.useEffect(e, t);
	}, e.useEffectEvent = function(e) {
		return T.H.useEffectEvent(e);
	}, e.useId = function() {
		return T.H.useId();
	}, e.useImperativeHandle = function(e, t, n) {
		return T.H.useImperativeHandle(e, t, n);
	}, e.useInsertionEffect = function(e, t) {
		return T.H.useInsertionEffect(e, t);
	}, e.useLayoutEffect = function(e, t) {
		return T.H.useLayoutEffect(e, t);
	}, e.useMemo = function(e, t) {
		return T.H.useMemo(e, t);
	}, e.useOptimistic = function(e, t) {
		return T.H.useOptimistic(e, t);
	}, e.useReducer = function(e, t, n) {
		return T.H.useReducer(e, t, n);
	}, e.useRef = function(e) {
		return T.H.useRef(e);
	}, e.useState = function(e) {
		return T.H.useState(e);
	}, e.useSyncExternalStore = function(e, t, n) {
		return T.H.useSyncExternalStore(e, t, n);
	}, e.useTransition = function() {
		return T.H.useTransition();
	}, e.version = "19.3.1";
})), n = /* @__PURE__ */ e(((e, n) => {
	n.exports = t();
})), r = /* @__PURE__ */ e(((e) => {
	function t(e, t) {
		var n = e.length;
		for (e.push(t); 0 < n;) {
			var r = n - 1 >>> 1, a = e[r];
			if (0 < i(a, t)) e[r] = t, e[n] = a, n = r;
			else break;
		}
	}
	function n(e) {
		return e.length === 0 ? null : e[0];
	}
	function r(e) {
		if (e.length === 0) return null;
		var t = e[0], n = e.pop();
		if (n !== t) {
			e[0] = n;
			for (var r = 0, a = e.length, o = a >>> 1; r < o;) {
				var s = 2 * (r + 1) - 1, c = e[s], l = s + 1, u = e[l];
				if (0 > i(c, n)) l < a && 0 > i(u, c) ? (e[r] = u, e[l] = n, r = l) : (e[r] = c, e[s] = n, r = s);
				else if (l < a && 0 > i(u, n)) e[r] = u, e[l] = n, r = l;
				else break;
			}
		}
		return t;
	}
	function i(e, t) {
		var n = e.sortIndex - t.sortIndex;
		return n === 0 ? e.id - t.id : n;
	}
	if (e.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
		var a = performance;
		e.unstable_now = function() {
			return a.now();
		};
	} else {
		var o = Date, s = o.now();
		e.unstable_now = function() {
			return o.now() - s;
		};
	}
	var c = [], l = [], u = 1, d = null, f = 3, p = !1, m = !1, h = !1, g = !1, _ = typeof setTimeout == "function" ? setTimeout : null, v = typeof clearTimeout == "function" ? clearTimeout : null, y = typeof setImmediate < "u" ? setImmediate : null;
	function b(e) {
		for (var i = n(l); i !== null;) {
			if (i.callback === null) r(l);
			else if (i.startTime <= e) r(l), i.sortIndex = i.expirationTime, t(c, i);
			else break;
			i = n(l);
		}
	}
	function x(e) {
		if (h = !1, b(e), !m) {
			if (n(c) !== null) m = !0, S || (S = !0, O());
			else {
				var t = n(l);
				t !== null && ne(x, t.startTime - e);
			}
		}
	}
	var S = !1, C = -1, w = 5, T = -1;
	function E() {
		return g ? !0 : !(e.unstable_now() - T < w);
	}
	function D() {
		if (g = !1, S) {
			var t = e.unstable_now();
			T = t;
			var i = !0;
			try {
				e: {
					m = !1, h && (h = !1, v(C), C = -1), p = !0;
					var a = f;
					try {
						t: {
							for (b(t), d = n(c); d !== null && !(d.expirationTime > t && E());) {
								var o = d.callback;
								if (typeof o == "function") {
									d.callback = null, f = d.priorityLevel;
									var s = o(d.expirationTime <= t);
									if (t = e.unstable_now(), typeof s == "function") {
										d.callback = s, b(t), i = !0;
										break t;
									}
									d === n(c) && r(c), b(t);
								} else r(c);
								d = n(c);
							}
							if (d !== null) i = !0;
							else {
								var u = n(l);
								u !== null && ne(x, u.startTime - t), i = !1;
							}
						}
						break e;
					} finally {
						d = null, f = a, p = !1;
					}
					i = void 0;
				}
			} finally {
				i ? O() : S = !1;
			}
		}
	}
	var O;
	if (typeof y == "function") O = function() {
		y(D);
	};
	else if (typeof MessageChannel < "u") {
		var ee = new MessageChannel(), te = ee.port2;
		ee.port1.onmessage = D, O = function() {
			te.postMessage(null);
		};
	} else O = function() {
		_(D, 0);
	};
	function ne(t, n) {
		C = _(function() {
			t(e.unstable_now());
		}, n);
	}
	e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(e) {
		e.callback = null;
	}, e.unstable_forceFrameRate = function(e) {
		0 > e || 125 < e ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported") : w = 0 < e ? Math.floor(1e3 / e) : 5;
	}, e.unstable_getCurrentPriorityLevel = function() {
		return f;
	}, e.unstable_next = function(e) {
		switch (f) {
			case 1:
			case 2:
			case 3:
				var t = 3;
				break;
			default: t = f;
		}
		var n = f;
		f = t;
		try {
			return e();
		} finally {
			f = n;
		}
	}, e.unstable_requestPaint = function() {
		g = !0;
	}, e.unstable_runWithPriority = function(e, t) {
		switch (e) {
			case 1:
			case 2:
			case 3:
			case 4:
			case 5: break;
			default: e = 3;
		}
		var n = f;
		f = e;
		try {
			return t();
		} finally {
			f = n;
		}
	}, e.unstable_scheduleCallback = function(r, i, a) {
		var o = e.unstable_now();
		switch (typeof a == "object" && a ? (a = a.delay, a = typeof a == "number" && 0 < a ? o + a : o) : a = o, r) {
			case 1:
				var s = -1;
				break;
			case 2:
				s = 250;
				break;
			case 5:
				s = 0x3fffffff;
				break;
			case 4:
				s = 1e4;
				break;
			default: s = 5e3;
		}
		return s = a + s, r = {
			id: u++,
			callback: i,
			priorityLevel: r,
			startTime: a,
			expirationTime: s,
			sortIndex: -1
		}, a > o ? (r.sortIndex = a, t(l, r), n(c) === null && r === n(l) && (h ? (v(C), C = -1) : h = !0, ne(x, a - o))) : (r.sortIndex = s, t(c, r), m || p || (m = !0, S || (S = !0, O()))), r;
	}, e.unstable_shouldYield = E, e.unstable_wrapCallback = function(e) {
		var t = f;
		return function() {
			var n = f;
			f = t;
			try {
				return e.apply(this, arguments);
			} finally {
				f = n;
			}
		};
	};
})), i = /* @__PURE__ */ e(((e, t) => {
	t.exports = r();
})), a = /* @__PURE__ */ e(((e) => {
	var t = n();
	function r(e) {
		var t = "https://react.dev/errors/" + e;
		if (1 < arguments.length) {
			t += "?args[]=" + encodeURIComponent(arguments[1]);
			for (var n = 2; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
		}
		return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
	}
	function i() {}
	var a = {
		d: {
			f: i,
			r: function() {
				throw Error(r(522));
			},
			D: i,
			C: i,
			L: i,
			m: i,
			X: i,
			S: i,
			M: i
		},
		p: 0,
		findDOMNode: null
	}, o = Symbol.for("react.portal"), s = Symbol.for("react.recoverable"), c = Symbol.for("react.optimistic_key");
	function l(e, t, n) {
		var r = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
		return {
			$$typeof: o,
			key: r == null ? null : r === c ? c : "" + r,
			children: e,
			containerInfo: t,
			implementation: n
		};
	}
	var u = t.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
	function d(e, t) {
		if (e === "font") return "";
		if (typeof t == "string") return t === "use-credentials" ? t : "";
	}
	e.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = a, e.browser = function(e) {
		return {
			$$typeof: s,
			_reason: e
		};
	}, e.createPortal = function(e, t) {
		var n = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
		if (!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11) throw Error(r(299));
		return l(e, t, null, n);
	}, e.flushSync = function(e) {
		var t = u.T, n = a.p;
		try {
			if (u.T = null, a.p = 2, e) return e();
		} finally {
			u.T = t, a.p = n, a.d.f();
		}
	}, e.preconnect = function(e, t) {
		typeof e == "string" && (t ? (t = t.crossOrigin, t = typeof t == "string" ? t === "use-credentials" ? t : "" : void 0) : t = null, a.d.C(e, t));
	}, e.prefetchDNS = function(e) {
		typeof e == "string" && a.d.D(e);
	}, e.preinit = function(e, t) {
		if (typeof e == "string" && t && typeof t.as == "string") {
			var n = t.as, r = d(n, t.crossOrigin), i = typeof t.integrity == "string" ? t.integrity : void 0, o = typeof t.fetchPriority == "string" ? t.fetchPriority : void 0;
			n === "style" ? a.d.S(e, typeof t.precedence == "string" ? t.precedence : void 0, {
				crossOrigin: r,
				integrity: i,
				fetchPriority: o
			}) : n === "script" && a.d.X(e, {
				crossOrigin: r,
				integrity: i,
				fetchPriority: o,
				nonce: typeof t.nonce == "string" ? t.nonce : void 0
			});
		}
	}, e.preinitModule = function(e, t) {
		if (typeof e == "string") {
			if (typeof t == "object" && t) {
				if (t.as == null || t.as === "script") {
					var n = d(t.as, t.crossOrigin);
					a.d.M(e, {
						crossOrigin: n,
						integrity: typeof t.integrity == "string" ? t.integrity : void 0,
						nonce: typeof t.nonce == "string" ? t.nonce : void 0,
						fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0
					});
				}
			} else t ?? a.d.M(e);
		}
	}, e.preload = function(e, t) {
		if (typeof e == "string" && typeof t == "object" && t && typeof t.as == "string") {
			var n = t.as, r = d(n, t.crossOrigin);
			a.d.L(e, n, {
				crossOrigin: r,
				integrity: typeof t.integrity == "string" ? t.integrity : void 0,
				nonce: typeof t.nonce == "string" ? t.nonce : void 0,
				type: typeof t.type == "string" ? t.type : void 0,
				fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0,
				referrerPolicy: typeof t.referrerPolicy == "string" ? t.referrerPolicy : void 0,
				imageSrcSet: typeof t.imageSrcSet == "string" ? t.imageSrcSet : void 0,
				imageSizes: typeof t.imageSizes == "string" ? t.imageSizes : void 0,
				media: typeof t.media == "string" ? t.media : void 0
			});
		}
	}, e.preloadModule = function(e, t) {
		if (typeof e == "string") {
			if (t) {
				var n = d(t.as, t.crossOrigin);
				a.d.m(e, {
					as: typeof t.as == "string" && t.as !== "script" ? t.as : void 0,
					crossOrigin: n,
					integrity: typeof t.integrity == "string" ? t.integrity : void 0,
					nonce: typeof t.nonce == "string" ? t.nonce : void 0,
					fetchPriority: typeof t.fetchPriority == "string" ? t.fetchPriority : void 0
				});
			} else a.d.m(e);
		}
	}, e.requestFormReset = function(e) {
		a.d.r(e);
	}, e.unstable_batchedUpdates = function(e, t) {
		return e(t);
	}, e.useFormState = function(e, t, n) {
		return u.H.useFormState(e, t, n);
	}, e.useFormStatus = function() {
		return u.H.useHostTransitionStatus();
	}, e.version = "19.3.1";
})), o = /* @__PURE__ */ e(((e, t) => {
	function n() {
		if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE == "function") try {
			__REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(n);
		} catch (e) {
			console.error(e);
		}
	}
	n(), t.exports = a();
})), s = /* @__PURE__ */ e(((e) => {
	var t = i(), r = n(), a = o();
	function s(e) {
		var t = "https://react.dev/errors/" + e;
		if (1 < arguments.length) {
			t += "?args[]=" + encodeURIComponent(arguments[1]);
			for (var n = 2; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
		}
		return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
	}
	function c(e) {
		return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11);
	}
	function l(e) {
		for (var t = e, n = t; n && !n.alternate;) t = n, t.flags & 4098 && (e = t.return), n = t.return;
		for (; t.return;) t = t.return;
		return t.tag === 3 ? e : null;
	}
	function u(e) {
		if (e.tag === 13) {
			var t = e.memoizedState;
			if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
		}
		return null;
	}
	function d(e) {
		if (e.tag === 31) {
			var t = e.memoizedState;
			if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
		}
		return null;
	}
	function f(e) {
		if (l(e) !== e) throw Error(s(188));
	}
	function p(e) {
		var t = e.alternate;
		if (!t) {
			if (t = l(e), t === null) throw Error(s(188));
			return t === e ? e : null;
		}
		for (var n = e, r = t;;) {
			var i = n.return;
			if (i === null) break;
			var a = i.alternate;
			if (a === null) {
				if (r = i.return, r !== null) {
					n = r;
					continue;
				}
				break;
			}
			if (i.child === a.child) {
				for (a = i.child; a;) {
					if (a === n) return f(i), e;
					if (a === r) return f(i), t;
					a = a.sibling;
				}
				throw Error(s(188));
			}
			if (n.return !== r.return) n = i, r = a;
			else {
				for (var o = !1, c = i.child; c;) {
					if (c === n) {
						o = !0, n = i, r = a;
						break;
					}
					if (c === r) {
						o = !0, r = i, n = a;
						break;
					}
					c = c.sibling;
				}
				if (!o) {
					for (c = a.child; c;) {
						if (c === n) {
							o = !0, n = a, r = i;
							break;
						}
						if (c === r) {
							o = !0, r = a, n = i;
							break;
						}
						c = c.sibling;
					}
					if (!o) throw Error(s(189));
				}
			}
			if (n.alternate !== r) throw Error(s(190));
		}
		if (n.tag !== 3) throw Error(s(188));
		return n.stateNode.current === n ? e : t;
	}
	function m(e) {
		var t = e.tag;
		if (t === 5 || t === 26 || t === 27 || t === 6) return e;
		for (e = e.child; e !== null;) {
			if (t = m(e), t !== null) return t;
			e = e.sibling;
		}
		return null;
	}
	function h(e, t, n, r, i, a) {
		for (; e !== null;) {
			if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && n(e, r, i, a) || (e.tag !== 22 || e.memoizedState === null) && (t || e.tag !== 5 && e.tag !== 27) && h(e.child, t, n, r, i, a)) return !0;
			e = e.sibling;
		}
		return !1;
	}
	function g(e) {
		for (e = e.return; e !== null;) {
			if (e.tag === 3 || e.tag === 5 || e.tag === 27) return e;
			e = e.return;
		}
		return null;
	}
	function _(e) {
		var t = !1;
		for (e = e.return; e !== null && (e.tag === 4 && (t = !0), e.tag !== 3 && e.tag !== 5 && e.tag !== 27);) e = e.return;
		return t;
	}
	function v(e) {
		var t = [null, null], n = g(e);
		return n === null || y(t, e, n.child, { foundSelf: !1 }), t;
	}
	function y(e, t, n, r) {
		for (; n !== null;) {
			if (n === t) r.foundSelf = !0;
			else if (n.tag === 5 || n.tag === 27 || n.tag === 6) {
				if (r.foundSelf) return e[1] = n, !0;
				e[0] = n;
			} else if ((n.tag !== 22 || n.memoizedState === null) && y(e, t, n.child, r)) return !0;
			n = n.sibling;
		}
		return !1;
	}
	function b(e) {
		switch (e.tag) {
			case 5:
			case 27:
			case 6: return e.stateNode;
			case 3: return e.stateNode.containerInfo;
			default: throw Error(s(559));
		}
	}
	var x = null, S = null;
	function C(e, t, n) {
		return e === n || e === t && (x = e, !0);
	}
	function w(e, t, n) {
		return e === n ? (S = e, !1) : e === t && (S !== null && (x = e), !0);
	}
	function T(e) {
		if (e === null) return null;
		do
			e = e === null ? null : e.return;
		while (e && e.tag !== 5 && e.tag !== 27 && e.tag !== 3);
		return e || null;
	}
	function E(e, t, n) {
		for (var r = 0, i = e; i; i = n(i)) r++;
		i = 0;
		for (var a = t; a; a = n(a)) i++;
		for (; 0 < r - i;) e = n(e), r--;
		for (; 0 < i - r;) t = n(t), i--;
		for (; r--;) {
			if (e === t || t !== null && e === t.alternate) return e;
			e = n(e), t = n(t);
		}
		return null;
	}
	var D = Object.assign, O = Symbol.for("react.element"), ee = Symbol.for("react.transitional.element"), te = Symbol.for("react.portal"), ne = Symbol.for("react.fragment"), k = Symbol.for("react.strict_mode"), re = Symbol.for("react.profiler"), A = Symbol.for("react.consumer"), ie = Symbol.for("react.context"), ae = Symbol.for("react.forward_ref"), oe = Symbol.for("react.suspense"), j = Symbol.for("react.suspense_list"), se = Symbol.for("react.memo"), M = Symbol.for("react.lazy"), ce = Symbol.for("react.activity"), le = Symbol.for("react.legacy_hidden"), ue = Symbol.for("react.memo_cache_sentinel"), de = Symbol.for("react.view_transition"), fe = Symbol.for("react.recoverable"), pe = Symbol.iterator;
	function me(e) {
		return typeof e != "object" || !e ? null : (e = pe && e[pe] || e["@@iterator"], typeof e == "function" ? e : null);
	}
	var he = Symbol.for("react.client.reference");
	function ge(e) {
		if (e == null) return null;
		if (typeof e == "function") return e.$$typeof === he ? null : e.displayName || e.name || null;
		if (typeof e == "string") return e;
		switch (e) {
			case ne: return "Fragment";
			case re: return "Profiler";
			case k: return "StrictMode";
			case oe: return "Suspense";
			case j: return "SuspenseList";
			case ce: return "Activity";
			case de: return "ViewTransition";
		}
		if (typeof e == "object") switch (e.$$typeof) {
			case te: return "Portal";
			case ie: return e.displayName || "Context";
			case A: return (e._context.displayName || "Context") + ".Consumer";
			case ae:
				var t = e.render;
				return e = e.displayName, e ||= (e = t.displayName || t.name || "", e === "" ? "ForwardRef" : "ForwardRef(" + e + ")");
			case se: return t = e.displayName || null, t === null ? ge(e.type) || "Memo" : t;
			case M:
				t = e._payload, e = e._init;
				try {
					return ge(e(t));
				} catch {}
		}
		return null;
	}
	var _e = Array.isArray, N = r.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, P = a.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, ve = {
		pending: !1,
		data: null,
		method: null,
		action: null
	}, ye = [], be = -1;
	function xe(e) {
		return { current: e };
	}
	function Se(e) {
		0 > be || (e.current = ye[be], ye[be] = null, be--);
	}
	function F(e, t) {
		be++, ye[be] = e.current, e.current = t;
	}
	var Ce = xe(null), we = xe(null), Te = xe(null), Ee = xe(null);
	function De(e, t) {
		switch (F(Te, t), F(we, e), F(Ce, null), t.nodeType) {
			case 9:
			case 11:
				e = (e = t.documentElement) && (e = e.namespaceURI) ? up(e) : 0;
				break;
			default: if (e = t.tagName, t = t.namespaceURI) t = up(t), e = dp(t, e);
			else switch (e) {
				case "svg":
					e = 1;
					break;
				case "math":
					e = 2;
					break;
				default: e = 0;
			}
		}
		Se(Ce), F(Ce, e);
	}
	function Oe() {
		Se(Ce), Se(we), Se(Te);
	}
	function ke(e) {
		var t = e.memoizedState;
		t !== null && (sh._currentValue = t.memoizedState, F(Ee, e)), t = Ce.current;
		var n = dp(t, e.type);
		t !== n && (F(we, e), F(Ce, n));
	}
	function Ae(e) {
		we.current === e && (Se(Ce), Se(we)), Ee.current === e && (Se(Ee), sh._currentValue = ve);
	}
	var je, Me;
	function Ne(e) {
		if (je === void 0) try {
			throw Error();
		} catch (e) {
			var t = e.stack.trim().match(/\n( *(at )?)/);
			je = t && t[1] || "", Me = -1 < e.stack.indexOf("\n    at") ? " (<anonymous>)" : -1 < e.stack.indexOf("@") ? "@unknown:0:0" : "";
		}
		return "\n" + je + e + Me;
	}
	var Pe = !1;
	function Fe(e, t) {
		if (!e || Pe) return "";
		Pe = !0;
		var n = Error.prepareStackTrace;
		Error.prepareStackTrace = void 0;
		try {
			var r = { DetermineComponentFrameRoot: function() {
				try {
					if (t) {
						var n = function() {
							throw Error();
						};
						if (Object.defineProperty(n.prototype, "props", { set: function() {
							throw Error();
						} }), typeof Reflect == "object" && Reflect.construct) {
							try {
								Reflect.construct(n, []);
							} catch (e) {
								var r = e;
							}
							Reflect.construct(e, [], n);
						} else {
							try {
								n.call();
							} catch (e) {
								r = e;
							}
							n = !1;
							try {
								var i = Object.getOwnPropertyDescriptor(e.prototype, "props");
								Object.defineProperty(e.prototype, "props", {
									configurable: !0,
									set: function() {
										throw Error();
									}
								}), n = !0, new e();
							} finally {
								n && (i === void 0 ? delete e.prototype.props : Object.defineProperty(e.prototype, "props", i));
							}
						}
					} else {
						try {
							throw Error();
						} catch (e) {
							r = e;
						}
						(n = e()) && typeof n.catch == "function" && n.catch(function() {});
					}
				} catch (e) {
					if (e && r && typeof e.stack == "string") return [e.stack, r.stack];
				}
				return [null, null];
			} };
			r.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
			var i = Object.getOwnPropertyDescriptor(r.DetermineComponentFrameRoot, "name");
			i && i.configurable && Object.defineProperty(r.DetermineComponentFrameRoot, "name", { value: "DetermineComponentFrameRoot" });
			var a = r.DetermineComponentFrameRoot(), o = a[0], s = a[1];
			if (o && s) {
				var c = o.split("\n"), l = s.split("\n");
				for (i = r = 0; r < c.length && !c[r].includes("DetermineComponentFrameRoot");) r++;
				for (; i < l.length && !l[i].includes("DetermineComponentFrameRoot");) i++;
				if (r === c.length || i === l.length) for (r = c.length - 1, i = l.length - 1; 1 <= r && 0 <= i && c[r] !== l[i];) i--;
				for (; 1 <= r && 0 <= i; r--, i--) if (c[r] !== l[i]) {
					if (r !== 1 || i !== 1) do
						if (r--, i--, 0 > i || c[r] !== l[i]) {
							var u = "\n" + c[r].replace(" at new ", " at ");
							return e.displayName && u.includes("<anonymous>") && (u = u.replace("<anonymous>", e.displayName)), u;
						}
					while (1 <= r && 0 <= i);
					break;
				}
			}
		} finally {
			Pe = !1, Error.prepareStackTrace = n;
		}
		return (n = e ? e.displayName || e.name : "") ? Ne(n) : "";
	}
	function Ie(e, t) {
		switch (e.tag) {
			case 26:
			case 27:
			case 5: return Ne(e.type);
			case 16: return Ne("Lazy");
			case 13: return e.child !== t && t !== null ? Ne("Suspense Fallback") : Ne("Suspense");
			case 19: return Ne("SuspenseList");
			case 0:
			case 15: return Fe(e.type, !1);
			case 11: return Fe(e.type.render, !1);
			case 1: return Fe(e.type, !0);
			case 31: return Ne("Activity");
			case 30: return Ne("ViewTransition");
			default: return "";
		}
	}
	function Le(e) {
		try {
			var t = "", n = null;
			do
				t += Ie(e, n), n = e, e = e.return;
			while (e);
			return t;
		} catch (e) {
			return "\nError generating stack: " + e.message + "\n" + e.stack;
		}
	}
	var Re = Object.prototype.hasOwnProperty, ze = t.unstable_scheduleCallback, Be = t.unstable_cancelCallback, Ve = t.unstable_shouldYield, He = t.unstable_requestPaint, Ue = t.unstable_now, We = t.unstable_getCurrentPriorityLevel, I = t.unstable_ImmediatePriority, Ge = t.unstable_UserBlockingPriority, Ke = t.unstable_NormalPriority, qe = t.unstable_LowPriority, Je = t.unstable_IdlePriority, Ye = t.log, Xe = t.unstable_setDisableYieldValue, Ze = null, Qe = null;
	function $e(e) {
		if (typeof Ye == "function" && Xe(e), Qe && typeof Qe.setStrictMode == "function") try {
			Qe.setStrictMode(Ze, e);
		} catch {}
	}
	var et = Math.clz32 ? Math.clz32 : rt, tt = Math.log, nt = Math.LN2;
	function rt(e) {
		return e >>>= 0, e === 0 ? 32 : 31 - (tt(e) / nt | 0) | 0;
	}
	var it = 256, L = 262144, at = 4194304;
	function ot(e) {
		var t = e & 42;
		if (t !== 0) return t;
		switch (e & -e) {
			case 1: return 1;
			case 2: return 2;
			case 4: return 4;
			case 8: return 8;
			case 16: return 16;
			case 32: return 32;
			case 64: return 64;
			case 128: return 128;
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072: return e & -e;
			case 262144:
			case 524288:
			case 1048576:
			case 2097152: return e & 3932160;
			case 4194304:
			case 8388608:
			case 16777216:
			case 33554432: return e & 62914560;
			case 67108864: return 67108864;
			case 0x8000000: return 0x8000000;
			case 268435456: return 268435456;
			case 536870912: return 536870912;
			case 0x40000000: return 0;
			default: return e;
		}
	}
	function st(e, t, n) {
		var r = e.pendingLanes;
		if (r === 0) return 0;
		var i = 0, a = e.suspendedLanes, o = e.pingedLanes;
		e = e.warmLanes;
		var s = r & 0x7ffffff;
		return s === 0 ? (s = r & ~a, s === 0 ? o === 0 ? n || (n = r & ~e, n !== 0 && (i = ot(n))) : i = ot(o) : i = ot(s)) : (r = s & ~a, r === 0 ? (o &= s, o === 0 ? n || (n = s & ~e, n !== 0 && (i = ot(n))) : i = ot(o)) : i = ot(r)), i === 0 ? 0 : t !== 0 && t !== i && (t & a) === 0 && (a = i & -i, n = t & -t, a >= n || a === 32 && n & 4194048) ? t : i;
	}
	function ct(e, t) {
		return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & t) === 0;
	}
	function lt(e, t) {
		t & 8 && (t |= t & 32);
		var n = e.entangledLanes;
		if (n !== 0) for (e = e.entanglements, n &= t; 0 < n;) {
			var r = 31 - et(n), i = 1 << r;
			t |= e[r], n &= ~i;
		}
		return t;
	}
	function ut(e, t) {
		switch (e) {
			case 1:
			case 2:
			case 4:
			case 8:
			case 64: return t + 250;
			case 16:
			case 32:
			case 128:
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072:
			case 262144:
			case 524288:
			case 1048576:
			case 2097152: return t + 5e3;
			default: return -1;
		}
	}
	function dt() {
		var e = at;
		return at <<= 1, !(at & 62914560) && (at = 4194304), e;
	}
	function ft(e) {
		for (var t = [], n = 0; 31 > n; n++) t.push(e);
		return t;
	}
	function pt(e, t) {
		e.pendingLanes |= t, t !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
	}
	function mt(e, t, n, r, i, a) {
		var o = e.pendingLanes;
		e.pendingLanes = n, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= n, e.entangledLanes &= n, e.errorRecoveryDisabledLanes &= n, e.shellSuspendCounter = 0;
		var s = e.entanglements, c = e.expirationTimes, l = e.hiddenUpdates;
		for (n = o & ~n; 0 < n;) {
			var u = 31 - et(n), d = 1 << u;
			s[u] = 0, c[u] = -1;
			var f = l[u];
			if (f !== null) for (l[u] = null, u = 0; u < f.length; u++) {
				var p = f[u];
				p !== null && (p.lane &= -536870913);
			}
			n &= ~d;
		}
		r !== 0 && ht(e, r, 0), a !== 0 && i === 0 && e.tag !== 0 && (e.suspendedLanes |= a & ~(o & ~t));
	}
	function ht(e, t, n) {
		e.pendingLanes |= t, e.suspendedLanes &= ~t;
		var r = 31 - et(t);
		e.entangledLanes |= t, e.entanglements[r] = e.entanglements[r] | 0x40000000 | n & 261930;
	}
	function gt(e, t) {
		var n = e.entangledLanes |= t;
		for (e = e.entanglements; n;) {
			var r = 31 - et(n), i = 1 << r;
			i & t | e[r] & t && (e[r] |= t), n &= ~i;
		}
	}
	function _t(e, t) {
		var n = t & -t;
		return n = n & 42 ? 1 : vt(n), (n & (e.suspendedLanes | t)) === 0 ? n : 0;
	}
	function vt(e) {
		switch (e) {
			case 2:
				e = 1;
				break;
			case 8:
				e = 4;
				break;
			case 32:
				e = 16;
				break;
			case 256:
			case 512:
			case 1024:
			case 2048:
			case 4096:
			case 8192:
			case 16384:
			case 32768:
			case 65536:
			case 131072:
			case 262144:
			case 524288:
			case 1048576:
			case 2097152:
			case 4194304:
			case 8388608:
			case 16777216:
			case 33554432:
				e = 128;
				break;
			case 268435456:
				e = 0x8000000;
				break;
			default: e = 0;
		}
		return e;
	}
	function yt(e) {
		return e &= -e, 2 < e ? 8 < e ? e & 0x7ffffff ? 32 : 268435456 : 8 : 2;
	}
	function bt() {
		var e = P.p;
		return e === 0 ? (e = window.event, e === void 0 ? 32 : Ch(e.type)) : e;
	}
	function xt(e, t) {
		var n = P.p;
		try {
			return P.p = e, t();
		} finally {
			P.p = n;
		}
	}
	var St = Math.random().toString(36).slice(2), Ct = "__reactFiber$" + St, wt = "__reactProps$" + St, Tt = "__reactContainer$" + St, Et = "__reactEvents$" + St, Dt = "__reactListeners$" + St, Ot = "__reactHandles$" + St, kt = "__reactResources$" + St, At = "__reactMarker$" + St, jt = "__reactLoad$" + St;
	function Mt(e) {
		delete e[Ct], delete e[wt], delete e[Dt], delete e[Ot];
	}
	function Nt(e) {
		var t;
		if (t = e[Ct]) return t;
		for (var n = e.parentNode; n;) {
			if (t = n[Tt] || n[Ct]) {
				if (n = t.alternate, t.child !== null || n !== null && n.child !== null) for (e = fm(e); e !== null;) {
					if (n = e[Ct]) return n;
					e = fm(e);
				}
				return t;
			}
			e = n, n = e.parentNode;
		}
		return null;
	}
	function Pt(e) {
		if (e = e[Ct] || e[Tt]) {
			var t = e.tag;
			if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3) return e;
		}
		return null;
	}
	function Ft(e) {
		var t = e.tag;
		if (t === 5 || t === 26 || t === 27 || t === 6) return e.stateNode;
		throw Error(s(33));
	}
	function It(e) {
		var t = e[kt];
		return t ||= e[kt] = {
			hoistableStyles: /* @__PURE__ */ new Map(),
			hoistableScripts: /* @__PURE__ */ new Map()
		};
	}
	function Lt(e) {
		e[At] = !0;
	}
	function Rt(e) {
		e[jt] = void 0;
	}
	var zt = /* @__PURE__ */ new Set(), Bt = {};
	function Vt(e, t) {
		Ht(e, t), Ht(e + "Capture", t);
	}
	function Ht(e, t) {
		for (Bt[e] = t, e = 0; e < t.length; e++) zt.add(t[e]);
	}
	var Ut = RegExp("^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"), Wt = {}, Gt = {};
	function Kt(e) {
		return Re.call(Gt, e) ? !0 : Re.call(Wt, e) ? !1 : Ut.test(e) ? Gt[e] = !0 : (Wt[e] = !0, !1);
	}
	var R = !1;
	function qt() {
		var e = R;
		return R = !1, e;
	}
	function Jt(e, t, n) {
		if (Kt(t)) {
			if (n === null) e.removeAttribute(t);
			else {
				switch (typeof n) {
					case "undefined":
					case "function":
					case "symbol":
						e.removeAttribute(t);
						return;
					case "boolean":
						var r = t.toLowerCase().slice(0, 5);
						if (r !== "data-" && r !== "aria-") {
							e.removeAttribute(t);
							return;
						}
				}
				e.setAttribute(t, n);
			}
		}
	}
	function Yt(e, t, n) {
		if (n === null) e.removeAttribute(t);
		else {
			switch (typeof n) {
				case "undefined":
				case "function":
				case "symbol":
				case "boolean":
					e.removeAttribute(t);
					return;
			}
			e.setAttribute(t, n);
		}
	}
	function Xt(e, t, n, r) {
		if (r === null) e.removeAttribute(n);
		else {
			switch (typeof r) {
				case "undefined":
				case "function":
				case "symbol":
				case "boolean":
					e.removeAttribute(n);
					return;
			}
			e.setAttributeNS(t, n, r);
		}
	}
	function Zt(e) {
		switch (typeof e) {
			case "bigint":
			case "boolean":
			case "number":
			case "string":
			case "undefined":
			case "object": return e;
			default: return "";
		}
	}
	function Qt(e) {
		var t = e.type;
		return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
	}
	function $t(e, t, n) {
		var r = Object.getOwnPropertyDescriptor(e.constructor.prototype, t);
		if (!e.hasOwnProperty(t) && r !== void 0 && typeof r.get == "function" && typeof r.set == "function") {
			var i = r.get, a = r.set;
			return Object.defineProperty(e, t, {
				configurable: !0,
				get: function() {
					return i.call(this);
				},
				set: function(e) {
					n = "" + e, a.call(this, e);
				}
			}), Object.defineProperty(e, t, { enumerable: r.enumerable }), {
				getValue: function() {
					return n;
				},
				setValue: function(e) {
					n = "" + e;
				},
				stopTracking: function() {
					e._valueTracker = null, delete e[t];
				}
			};
		}
	}
	function en(e) {
		if (!e._valueTracker) {
			var t = Qt(e) ? "checked" : "value";
			e._valueTracker = $t(e, t, "" + e[t]);
		}
	}
	function tn(e) {
		if (!e) return !1;
		var t = e._valueTracker;
		if (!t) return !0;
		var n = t.getValue(), r = "";
		return e && (r = Qt(e) ? e.checked ? "true" : "false" : e.value), e = r, e !== n && (t.setValue(e), !0);
	}
	var nn = /[\n"\\]/g;
	function rn(e) {
		return e.replace(nn, function(e) {
			return "\\" + e.charCodeAt(0).toString(16) + " ";
		});
	}
	function an(e, t, n, r, i, a, o, s) {
		e.name = "", o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" ? e.type = o : e.removeAttribute("type"), t == null ? o !== "submit" && o !== "reset" || e.removeAttribute("value") : o === "number" ? (t === 0 && e.value === "" || e.value != t) && (e.value = "" + Zt(t)) : e.value !== "" + Zt(t) && (e.value = "" + Zt(t)), t == null ? n == null ? r != null && e.removeAttribute("value") : sn(e, Zt(n)) : o === "number" && e.value == t ? sn(e, Zt(e.value)) : sn(e, Zt(t)), i == null && a != null && (e.defaultChecked = !!a), i != null && (e.checked = i && typeof i != "function" && typeof i != "symbol"), s != null && typeof s != "function" && typeof s != "symbol" && typeof s != "boolean" ? e.name = "" + Zt(s) : e.removeAttribute("name");
	}
	function on(e, t, n, r, i, a, o, s) {
		if (a != null && typeof a != "function" && typeof a != "symbol" && typeof a != "boolean" && (e.type = a), t != null || n != null) {
			if (!(a !== "submit" && a !== "reset" || t != null)) {
				en(e);
				return;
			}
			n = n == null ? "" : "" + Zt(n), t = t == null ? n : "" + Zt(t), s || t === e.value || (e.value = t), e.defaultValue = t;
		}
		r ??= i, r = typeof r != "function" && typeof r != "symbol" && !!r, e.checked = s ? e.checked : !!r, e.defaultChecked = !!r, o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" && (e.name = o), en(e);
	}
	function sn(e, t) {
		e.defaultValue !== "" + t && (e.defaultValue = "" + t);
	}
	function cn(e, t, n, r) {
		if (e = e.options, t) {
			t = {};
			for (var i = 0; i < n.length; i++) t["$" + n[i]] = !0;
			for (n = 0; n < e.length; n++) i = t.hasOwnProperty("$" + e[n].value), e[n].selected !== i && (e[n].selected = i), i && r && (e[n].defaultSelected = !0);
		} else {
			for (n = "" + Zt(n), t = null, i = 0; i < e.length; i++) {
				if (e[i].value === n) {
					e[i].selected = !0, r && (e[i].defaultSelected = !0);
					return;
				}
				t !== null || e[i].disabled || (t = e[i]);
			}
			t !== null && (t.selected = !0);
		}
	}
	function ln(e, t, n) {
		t != null && (t = "" + Zt(t), t !== e.value && (e.value = t), n == null) ? e.defaultValue !== t && (e.defaultValue = t) : e.defaultValue = n == null ? "" : "" + Zt(n);
	}
	function un(e, t, n, r) {
		if (t == null) {
			if (r != null) {
				if (n != null) throw Error(s(92));
				if (_e(r)) {
					if (1 < r.length) throw Error(s(93));
					r = r[0];
				}
				n = r;
			}
			n ??= "", t = n;
		}
		n = Zt(t), e.defaultValue = n, r = e.textContent, r === n && r !== "" && r !== null && (e.value = r), en(e);
	}
	function dn(e, t) {
		if (t) {
			var n = e.firstChild;
			if (n && n === e.lastChild && n.nodeType === 3) {
				n.nodeValue = t;
				return;
			}
		}
		e.textContent = t;
	}
	var fn = new Set("animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(" "));
	function pn(e, t, n) {
		var r = t.indexOf("--") === 0;
		n == null || typeof n == "boolean" || n === "" ? r ? e.setProperty(t, "") : t === "float" ? e.cssFloat = "" : e[t] = "" : r ? e.setProperty(t, n) : typeof n != "number" || n === 0 || fn.has(t) ? t === "float" ? e.cssFloat = n : e[t] = ("" + n).trim() : e[t] = n + "px";
	}
	function mn(e, t, n) {
		if (t != null && typeof t != "object") throw Error(s(62));
		if (e = e.style, n != null) {
			for (var r in n) !n.hasOwnProperty(r) || t != null && t.hasOwnProperty(r) || (r.indexOf("--") === 0 ? e.setProperty(r, "") : r === "float" ? e.cssFloat = "" : e[r] = "", R = !0);
			for (var i in t) r = t[i], t.hasOwnProperty(i) && n[i] !== r && (pn(e, i, r), R = !0);
		} else for (var a in t) t.hasOwnProperty(a) && pn(e, a, t[a]);
	}
	function hn(e) {
		if (e.indexOf("-") === -1) return !1;
		switch (e) {
			case "annotation-xml":
			case "color-profile":
			case "font-face":
			case "font-face-src":
			case "font-face-uri":
			case "font-face-format":
			case "font-face-name":
			case "missing-glyph": return !1;
			default: return !0;
		}
	}
	var gn = /* @__PURE__ */ new Map([
		["acceptCharset", "accept-charset"],
		["htmlFor", "for"],
		["httpEquiv", "http-equiv"],
		["crossOrigin", "crossorigin"],
		["accentHeight", "accent-height"],
		["alignmentBaseline", "alignment-baseline"],
		["arabicForm", "arabic-form"],
		["baselineShift", "baseline-shift"],
		["capHeight", "cap-height"],
		["clipPath", "clip-path"],
		["clipRule", "clip-rule"],
		["colorInterpolation", "color-interpolation"],
		["colorInterpolationFilters", "color-interpolation-filters"],
		["colorProfile", "color-profile"],
		["colorRendering", "color-rendering"],
		["dominantBaseline", "dominant-baseline"],
		["enableBackground", "enable-background"],
		["fillOpacity", "fill-opacity"],
		["fillRule", "fill-rule"],
		["floodColor", "flood-color"],
		["floodOpacity", "flood-opacity"],
		["fontFamily", "font-family"],
		["fontSize", "font-size"],
		["fontSizeAdjust", "font-size-adjust"],
		["fontStretch", "font-stretch"],
		["fontStyle", "font-style"],
		["fontVariant", "font-variant"],
		["fontWeight", "font-weight"],
		["glyphName", "glyph-name"],
		["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
		["glyphOrientationVertical", "glyph-orientation-vertical"],
		["horizAdvX", "horiz-adv-x"],
		["horizOriginX", "horiz-origin-x"],
		["imageRendering", "image-rendering"],
		["letterSpacing", "letter-spacing"],
		["lightingColor", "lighting-color"],
		["markerEnd", "marker-end"],
		["markerMid", "marker-mid"],
		["markerStart", "marker-start"],
		["maskType", "mask-type"],
		["overlinePosition", "overline-position"],
		["overlineThickness", "overline-thickness"],
		["paintOrder", "paint-order"],
		["panose-1", "panose-1"],
		["pointerEvents", "pointer-events"],
		["renderingIntent", "rendering-intent"],
		["shapeRendering", "shape-rendering"],
		["stopColor", "stop-color"],
		["stopOpacity", "stop-opacity"],
		["strikethroughPosition", "strikethrough-position"],
		["strikethroughThickness", "strikethrough-thickness"],
		["strokeDasharray", "stroke-dasharray"],
		["strokeDashoffset", "stroke-dashoffset"],
		["strokeLinecap", "stroke-linecap"],
		["strokeLinejoin", "stroke-linejoin"],
		["strokeMiterlimit", "stroke-miterlimit"],
		["strokeOpacity", "stroke-opacity"],
		["strokeWidth", "stroke-width"],
		["textAnchor", "text-anchor"],
		["textDecoration", "text-decoration"],
		["textRendering", "text-rendering"],
		["transformOrigin", "transform-origin"],
		["underlinePosition", "underline-position"],
		["underlineThickness", "underline-thickness"],
		["unicodeBidi", "unicode-bidi"],
		["unicodeRange", "unicode-range"],
		["unitsPerEm", "units-per-em"],
		["vAlphabetic", "v-alphabetic"],
		["vHanging", "v-hanging"],
		["vIdeographic", "v-ideographic"],
		["vMathematical", "v-mathematical"],
		["vectorEffect", "vector-effect"],
		["vertAdvY", "vert-adv-y"],
		["vertOriginX", "vert-origin-x"],
		["vertOriginY", "vert-origin-y"],
		["wordSpacing", "word-spacing"],
		["writingMode", "writing-mode"],
		["xmlnsXlink", "xmlns:xlink"],
		["xHeight", "x-height"]
	]), _n = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
	function vn(e) {
		return _n.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
	}
	function yn() {}
	var bn = null;
	function xn(e) {
		return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
	}
	var Sn = null, Cn = null;
	function wn(e) {
		var t = Pt(e);
		if (t && (e = t.stateNode)) {
			var n = e[wt] || null;
			switch (e = t.stateNode, t.type) {
				case "input":
					if (an(e, n.value, n.defaultValue, n.defaultValue, n.checked, n.defaultChecked, n.type, n.name), t = n.name, n.type === "radio" && t != null) {
						for (n = e; n.parentNode;) n = n.parentNode;
						for (n = n.querySelectorAll("input[name=\"" + rn("" + t) + "\"][type=\"radio\"]"), t = 0; t < n.length; t++) {
							var r = n[t];
							if (r !== e && r.form === e.form) {
								var i = r[wt] || null;
								if (!i) throw Error(s(90));
								an(r, i.value, i.defaultValue, i.defaultValue, i.checked, i.defaultChecked, i.type, i.name);
							}
						}
						for (t = 0; t < n.length; t++) r = n[t], r.form === e.form && tn(r);
					}
					break;
				case "textarea":
					ln(e, n.value, n.defaultValue);
					break;
				case "select": t = n.value, t != null && cn(e, !!n.multiple, t, !1);
			}
		}
	}
	var Tn = !1;
	function En(e, t, n) {
		if (Tn) return e(t, n);
		Tn = !0;
		try {
			return e(t);
		} finally {
			if (Tn = !1, (Sn !== null || Cn !== null) && (zd(), Sn && (t = Sn, e = Cn, Cn = Sn = null, wn(t), e))) for (t = 0; t < e.length; t++) wn(e[t]);
		}
	}
	function Dn(e, t) {
		var n = e.stateNode;
		if (n === null) return null;
		var r = n[wt] || null;
		if (r === null) return null;
		switch (n = r[t], t) {
			case "onClick":
			case "onClickCapture":
			case "onDoubleClick":
			case "onDoubleClickCapture":
			case "onMouseDown":
			case "onMouseDownCapture":
			case "onMouseMove":
			case "onMouseMoveCapture":
			case "onMouseUp":
			case "onMouseUpCapture":
			case "onMouseEnter":
				(r = !r.disabled) || (e = e.type, r = e !== "button" && e !== "input" && e !== "select" && e !== "textarea"), e = !r;
				break;
			default: e = !1;
		}
		if (e) return null;
		if (n && typeof n != "function") throw Error(s(231, t, typeof n));
		return n;
	}
	var On = typeof window < "u" && window.document !== void 0 && window.document.createElement !== void 0, kn = !1;
	if (On) try {
		var An = {};
		Object.defineProperty(An, "passive", { get: function() {
			kn = !0;
		} }), window.addEventListener("test", An, An), window.removeEventListener("test", An, An);
	} catch {
		kn = !1;
	}
	var jn = null, Mn = null, Nn = null;
	function Pn() {
		if (Nn) return Nn;
		var e, t = Mn, n = t.length, r, i = "value" in jn ? jn.value : jn.textContent, a = i.length;
		for (e = 0; e < n && t[e] === i[e]; e++);
		var o = n - e;
		for (r = 1; r <= o && t[n - r] === i[a - r]; r++);
		return Nn = i.slice(e, 1 < r ? 1 - r : void 0);
	}
	function Fn(e) {
		var t = e.keyCode;
		return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
	}
	function In() {
		return !0;
	}
	function Ln() {
		return !1;
	}
	function Rn(e) {
		function t(t, n, r, i, a) {
			for (var o in this._reactName = t, this._targetInst = r, this.type = n, this.nativeEvent = i, this.target = a, this.currentTarget = null, e) e.hasOwnProperty(o) && (t = e[o], this[o] = t ? t(i) : i[o]);
			return this.isDefaultPrevented = (i.defaultPrevented == null ? !1 === i.returnValue : i.defaultPrevented) ? In : Ln, this.isPropagationStopped = Ln, this;
		}
		return D(t.prototype, {
			preventDefault: function() {
				this.defaultPrevented = !0;
				var e = this.nativeEvent;
				e && (e.preventDefault ? e.preventDefault() : typeof e.returnValue != "unknown" && (e.returnValue = !1), this.isDefaultPrevented = In);
			},
			stopPropagation: function() {
				var e = this.nativeEvent;
				e && (e.stopPropagation ? e.stopPropagation() : typeof e.cancelBubble != "unknown" && (e.cancelBubble = !0), this.isPropagationStopped = In);
			},
			persist: function() {},
			isPersistent: In
		}), t;
	}
	var zn = {
		eventPhase: 0,
		bubbles: 0,
		cancelable: 0,
		timeStamp: function(e) {
			return e.timeStamp || Date.now();
		},
		defaultPrevented: 0,
		isTrusted: 0
	}, Bn = Rn(zn), Vn = D({}, zn, {
		view: 0,
		detail: 0
	}), Hn = Rn(Vn), Un, Wn, Gn, Kn = D({}, Vn, {
		screenX: 0,
		screenY: 0,
		clientX: 0,
		clientY: 0,
		pageX: 0,
		pageY: 0,
		ctrlKey: 0,
		shiftKey: 0,
		altKey: 0,
		metaKey: 0,
		getModifierState: rr,
		button: 0,
		buttons: 0,
		relatedTarget: function(e) {
			return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
		},
		movementX: function(e) {
			return "movementX" in e ? e.movementX : (e !== Gn && (Gn && e.type === "mousemove" ? (Un = e.screenX - Gn.screenX, Wn = e.screenY - Gn.screenY) : Wn = Un = 0, Gn = e), Un);
		},
		movementY: function(e) {
			return "movementY" in e ? e.movementY : Wn;
		}
	}), qn = Rn(Kn), Jn = Rn(D({}, Kn, { dataTransfer: 0 })), Yn = Rn(D({}, Vn, { relatedTarget: 0 })), Xn = Rn(D({}, zn, {
		animationName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), Zn = Rn(D({}, zn, { clipboardData: function(e) {
		return "clipboardData" in e ? e.clipboardData : window.clipboardData;
	} })), Qn = Rn(D({}, zn, { data: 0 })), $n = {
		Esc: "Escape",
		Spacebar: " ",
		Left: "ArrowLeft",
		Up: "ArrowUp",
		Right: "ArrowRight",
		Down: "ArrowDown",
		Del: "Delete",
		Win: "OS",
		Menu: "ContextMenu",
		Apps: "ContextMenu",
		Scroll: "ScrollLock",
		MozPrintableKey: "Unidentified"
	}, er = {
		8: "Backspace",
		9: "Tab",
		12: "Clear",
		13: "Enter",
		16: "Shift",
		17: "Control",
		18: "Alt",
		19: "Pause",
		20: "CapsLock",
		27: "Escape",
		32: " ",
		33: "PageUp",
		34: "PageDown",
		35: "End",
		36: "Home",
		37: "ArrowLeft",
		38: "ArrowUp",
		39: "ArrowRight",
		40: "ArrowDown",
		45: "Insert",
		46: "Delete",
		112: "F1",
		113: "F2",
		114: "F3",
		115: "F4",
		116: "F5",
		117: "F6",
		118: "F7",
		119: "F8",
		120: "F9",
		121: "F10",
		122: "F11",
		123: "F12",
		144: "NumLock",
		145: "ScrollLock",
		224: "Meta"
	}, tr = {
		Alt: "altKey",
		Control: "ctrlKey",
		Meta: "metaKey",
		Shift: "shiftKey"
	};
	function nr(e) {
		var t = this.nativeEvent;
		return t.getModifierState ? t.getModifierState(e) : (e = tr[e]) ? !!t[e] : !1;
	}
	function rr() {
		return nr;
	}
	var ir = Rn(D({}, Vn, {
		key: function(e) {
			if (e.key) {
				var t = $n[e.key] || e.key;
				if (t !== "Unidentified") return t;
			}
			return e.type === "keypress" ? (e = Fn(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? er[e.keyCode] || "Unidentified" : "";
		},
		code: 0,
		location: 0,
		ctrlKey: 0,
		shiftKey: 0,
		altKey: 0,
		metaKey: 0,
		repeat: 0,
		locale: 0,
		getModifierState: rr,
		charCode: function(e) {
			return e.type === "keypress" ? Fn(e) : 0;
		},
		keyCode: function(e) {
			return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		},
		which: function(e) {
			return e.type === "keypress" ? Fn(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
		}
	})), ar = Rn(D({}, Kn, {
		pointerId: 0,
		width: 0,
		height: 0,
		pressure: 0,
		tangentialPressure: 0,
		tiltX: 0,
		tiltY: 0,
		twist: 0,
		pointerType: 0,
		isPrimary: 0
	})), or = Rn(D({}, zn, { submitter: 0 })), sr = Rn(D({}, Vn, {
		touches: 0,
		targetTouches: 0,
		changedTouches: 0,
		altKey: 0,
		metaKey: 0,
		ctrlKey: 0,
		shiftKey: 0,
		getModifierState: rr
	})), cr = Rn(D({}, zn, {
		propertyName: 0,
		elapsedTime: 0,
		pseudoElement: 0
	})), lr = Rn(D({}, Kn, {
		deltaX: function(e) {
			return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
		},
		deltaY: function(e) {
			return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
		},
		deltaZ: 0,
		deltaMode: 0
	})), ur = Rn(D({}, zn, {
		newState: 0,
		oldState: 0,
		source: 0
	})), dr = [
		9,
		13,
		27,
		32
	], fr = On && "CompositionEvent" in window, pr = null;
	On && "documentMode" in document && (pr = document.documentMode);
	var mr = On && "TextEvent" in window && !pr, hr = On && (!fr || pr && 8 < pr && 11 >= pr), gr = " ", _r = !1;
	function vr(e, t) {
		switch (e) {
			case "keyup": return dr.indexOf(t.keyCode) !== -1;
			case "keydown": return t.keyCode !== 229;
			case "keypress":
			case "mousedown":
			case "focusout": return !0;
			default: return !1;
		}
	}
	function yr(e) {
		return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
	}
	var br = !1;
	function xr(e, t) {
		switch (e) {
			case "compositionend": return yr(t);
			case "keypress": return t.which === 32 ? (_r = !0, gr) : null;
			case "textInput": return e = t.data, e === gr && _r ? null : e;
			default: return null;
		}
	}
	function Sr(e, t) {
		if (br) return e === "compositionend" || !fr && vr(e, t) ? (e = Pn(), Nn = Mn = jn = null, br = !1, e) : null;
		switch (e) {
			case "paste": return null;
			case "keypress":
				if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
					if (t.char && 1 < t.char.length) return t.char;
					if (t.which) return String.fromCharCode(t.which);
				}
				return null;
			case "compositionend": return hr && t.locale !== "ko" ? null : t.data;
			default: return null;
		}
	}
	var Cr = {
		color: !0,
		date: !0,
		datetime: !0,
		"datetime-local": !0,
		email: !0,
		month: !0,
		number: !0,
		password: !0,
		range: !0,
		search: !0,
		tel: !0,
		text: !0,
		time: !0,
		url: !0,
		week: !0
	};
	function wr(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t === "input" ? !!Cr[e.type] : t === "textarea";
	}
	function Tr(e, t, n, r) {
		Sn ? Cn ? Cn.push(r) : Cn = [r] : Sn = r, t = Jf(t, "onChange"), 0 < t.length && (n = new Bn("onChange", "change", null, n, r), e.push({
			event: n,
			listeners: t
		}));
	}
	var Er = null, Dr = null;
	function Or(e) {
		Vf(e, 0);
	}
	function kr(e) {
		if (tn(Ft(e))) return e;
	}
	function Ar(e, t) {
		if (e === "change") return t;
	}
	var jr = !1;
	if (On) {
		var Mr;
		if (On) {
			var Nr = "oninput" in document;
			if (!Nr) {
				var Pr = document.createElement("div");
				Pr.setAttribute("oninput", "return;"), Nr = typeof Pr.oninput == "function";
			}
			Mr = Nr;
		} else Mr = !1;
		jr = Mr && (!document.documentMode || 9 < document.documentMode);
	}
	function Fr() {
		Er && (Er.detachEvent("onpropertychange", Ir), Dr = Er = null);
	}
	function Ir(e) {
		if (e.propertyName === "value" && kr(Dr)) {
			var t = [];
			Tr(t, Dr, e, xn(e)), En(Or, t);
		}
	}
	function Lr(e, t, n) {
		e === "focusin" ? (Fr(), Er = t, Dr = n, Er.attachEvent("onpropertychange", Ir)) : e === "focusout" && Fr();
	}
	function Rr(e) {
		if (e === "selectionchange" || e === "keyup" || e === "keydown") return kr(Dr);
	}
	function zr(e, t) {
		if (e === "click") return kr(t);
	}
	function Br(e, t) {
		if (e === "input" || e === "change") return kr(t);
	}
	function Vr(e, t) {
		return e === t && (e !== 0 || 1 / e == 1 / t) || e !== e && t !== t;
	}
	var Hr = typeof Object.is == "function" ? Object.is : Vr;
	function Ur(e, t) {
		if (Hr(e, t)) return !0;
		if (typeof e != "object" || !e || typeof t != "object" || !t) return !1;
		var n = Object.keys(e), r = Object.keys(t);
		if (n.length !== r.length) return !1;
		for (r = 0; r < n.length; r++) {
			var i = n[r];
			if (!Re.call(t, i) || !Hr(e[i], t[i])) return !1;
		}
		return !0;
	}
	function Wr(e) {
		if (e ||= typeof document < "u" ? document : void 0, e === void 0) return null;
		try {
			return e.activeElement || e.body;
		} catch {
			return e.body;
		}
	}
	function Gr(e) {
		for (; e && e.firstChild;) e = e.firstChild;
		return e;
	}
	function Kr(e, t) {
		var n = Gr(e);
		e = 0;
		for (var r; n;) {
			if (n.nodeType === 3) {
				if (r = e + n.textContent.length, e <= t && r >= t) return {
					node: n,
					offset: t - e
				};
				e = r;
			}
			e: {
				for (; n;) {
					if (n.nextSibling) {
						n = n.nextSibling;
						break e;
					}
					n = n.parentNode;
				}
				n = void 0;
			}
			n = Gr(n);
		}
	}
	function qr(e, t) {
		return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? qr(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
	}
	function Jr(e) {
		e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
		for (var t = Wr(e.document); t instanceof e.HTMLIFrameElement;) {
			try {
				var n = typeof t.contentWindow.location.href == "string";
			} catch {
				n = !1;
			}
			if (n) e = t.contentWindow;
			else break;
			t = Wr(e.document);
		}
		return t;
	}
	function Yr(e) {
		var t = e && e.nodeName && e.nodeName.toLowerCase();
		return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
	}
	var Xr = On && "documentMode" in document && 11 >= document.documentMode, Zr = null, Qr = null, $r = null, ei = !1;
	function ti(e, t, n) {
		var r = n.window === n ? n.document : n.nodeType === 9 ? n : n.ownerDocument;
		ei || Zr == null || Zr !== Wr(r) || (r = Zr, "selectionStart" in r && Yr(r) ? r = {
			start: r.selectionStart,
			end: r.selectionEnd
		} : (r = (r.ownerDocument && r.ownerDocument.defaultView || window).getSelection(), r = {
			anchorNode: r.anchorNode,
			anchorOffset: r.anchorOffset,
			focusNode: r.focusNode,
			focusOffset: r.focusOffset
		}), $r && Ur($r, r) || ($r = r, r = Jf(Qr, "onSelect"), 0 < r.length && (t = new Bn("onSelect", "select", null, t, n), e.push({
			event: t,
			listeners: r
		}), t.target = Zr)));
	}
	function ni(e, t) {
		var n = {};
		return n[e.toLowerCase()] = t.toLowerCase(), n["Webkit" + e] = "webkit" + t, n["Moz" + e] = "moz" + t, n;
	}
	var ri = {
		animationend: ni("Animation", "AnimationEnd"),
		animationiteration: ni("Animation", "AnimationIteration"),
		animationstart: ni("Animation", "AnimationStart"),
		transitionrun: ni("Transition", "TransitionRun"),
		transitionstart: ni("Transition", "TransitionStart"),
		transitioncancel: ni("Transition", "TransitionCancel"),
		transitionend: ni("Transition", "TransitionEnd")
	}, ii = {}, ai = {};
	On && (ai = document.createElement("div").style, "AnimationEvent" in window || (delete ri.animationend.animation, delete ri.animationiteration.animation, delete ri.animationstart.animation), "TransitionEvent" in window || delete ri.transitionend.transition);
	function oi(e) {
		if (ii[e]) return ii[e];
		if (!ri[e]) return e;
		var t = ri[e], n;
		for (n in t) if (t.hasOwnProperty(n) && n in ai) return ii[e] = t[n];
		return e;
	}
	var si = oi("animationend"), ci = oi("animationiteration"), li = oi("animationstart"), ui = oi("transitionrun"), di = oi("transitionstart"), fi = oi("transitioncancel"), pi = oi("transitionend"), mi = /* @__PURE__ */ new Map(), hi = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error fullscreenChange fullscreenError gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(" ");
	hi.push("scrollEnd");
	function gi(e, t) {
		mi.set(e, t), Vt(t, [e]);
	}
	var _i = 0;
	function vi(e, t) {
		if (e.name != null && e.name !== "auto") return e.name;
		if (t.autoName !== null) return t.autoName;
		e = bd.identifierPrefix;
		var n = _i++;
		return e = "_" + e + "t_" + n.toString(32) + "_", t.autoName = e;
	}
	function yi(e) {
		if (e == null || typeof e == "string") return e;
		var t = null, n = Od;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = e[n[r]];
			if (i != null) {
				if (i === "none") return "none";
				t = t == null ? i : t + (" " + i);
			}
		}
		return t ?? e.default;
	}
	function bi(e, t) {
		return e = yi(e), t = yi(t), t == null ? e === "auto" ? null : e : t === "auto" ? null : t;
	}
	var xi = typeof reportError == "function" ? reportError : function(e) {
		if (typeof window == "object" && typeof window.ErrorEvent == "function") {
			var t = new window.ErrorEvent("error", {
				bubbles: !0,
				cancelable: !0,
				message: typeof e == "object" && e && typeof e.message == "string" ? String(e.message) : String(e),
				error: e
			});
			if (!window.dispatchEvent(t)) return;
		} else if (typeof process == "object" && typeof process.emit == "function") {
			process.emit("uncaughtException", e);
			return;
		}
		console.error(e);
	}, Si = [], Ci = 0, wi = 0;
	function Ti() {
		for (var e = Ci, t = wi = Ci = 0; t < e;) {
			var n = Si[t];
			Si[t++] = null;
			var r = Si[t];
			Si[t++] = null;
			var i = Si[t];
			Si[t++] = null;
			var a = Si[t];
			if (Si[t++] = null, r !== null && i !== null) {
				var o = r.pending;
				o === null ? i.next = i : (i.next = o.next, o.next = i), r.pending = i;
			}
			a !== 0 && ki(n, i, a);
		}
	}
	function Ei(e, t, n, r) {
		Si[Ci++] = e, Si[Ci++] = t, Si[Ci++] = n, Si[Ci++] = r, wi |= r, e.lanes |= r, e = e.alternate, e !== null && (e.lanes |= r);
	}
	function Di(e, t, n, r) {
		return Ei(e, t, n, r), Ai(e);
	}
	function Oi(e, t) {
		return Ei(e, null, null, t), Ai(e);
	}
	function ki(e, t, n) {
		e.lanes |= n;
		var r = e.alternate;
		r !== null && (r.lanes |= n);
		for (var i = !1, a = e.return; a !== null;) a.childLanes |= n, r = a.alternate, r !== null && (r.childLanes |= n), a.tag === 22 && (e = a.stateNode, e === null || e._visibility & 1 || (i = !0)), e = a, a = a.return;
		return e.tag === 3 ? (a = e.stateNode, i && t !== null && (i = 31 - et(n), e = a.hiddenUpdates, r = e[i], r === null ? e[i] = [t] : r.push(t), t.lane = n | 536870912), a) : null;
	}
	function Ai(e) {
		if (50 < kd) throw kd = 0, Ad = null, Error(s(185));
		for (var t = e.return; t !== null;) e = t, t = e.return;
		return e.tag === 3 ? e.stateNode : null;
	}
	var ji = {};
	function Mi(e, t, n, r) {
		this.tag = e, this.key = n, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = r, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
	}
	function Ni(e, t, n, r) {
		return new Mi(e, t, n, r);
	}
	function Pi(e) {
		return e = e.prototype, !(!e || !e.isReactComponent);
	}
	function Fi(e, t) {
		var n = e.alternate;
		return n === null ? (n = Ni(e.tag, t, e.key, e.mode), n.elementType = e.elementType, n.type = e.type, n.stateNode = e.stateNode, n.alternate = e, e.alternate = n) : (n.pendingProps = t, n.type = e.type, n.flags = 0, n.subtreeFlags = 0, n.deletions = null), n.flags = e.flags & 0x47f00000, n.childLanes = e.childLanes, n.lanes = e.lanes, n.child = e.child, n.memoizedProps = e.memoizedProps, n.memoizedState = e.memoizedState, n.updateQueue = e.updateQueue, t = e.dependencies, n.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}, n.sibling = e.sibling, n.index = e.index, n.ref = e.ref, n.refCleanup = e.refCleanup, n;
	}
	function Ii(e, t) {
		e.flags &= 0x47f00002;
		var n = e.alternate;
		return n === null ? (e.childLanes = 0, e.lanes = t, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = n.childLanes, e.lanes = n.lanes, e.child = n.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = n.memoizedProps, e.memoizedState = n.memoizedState, e.updateQueue = n.updateQueue, e.type = n.type, t = n.dependencies, e.dependencies = t === null ? null : {
			lanes: t.lanes,
			firstContext: t.firstContext
		}), e;
	}
	function Li(e, t, n, r, i, a) {
		var o = 0;
		if (r = e, typeof r == "function") Pi(r) && (o = 1);
		else if (typeof r == "string") o = qm(e, n, Ce.current) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
		else e: switch (r) {
			case ce: return e = Ni(31, n, t, i), e.elementType = ce, e.lanes = a, e;
			case ne: return Ri(n.children, i, a, t);
			case k:
				o = 8, i |= 24;
				break;
			case re: return e = Ni(12, n, t, i | 2), e.elementType = re, e.lanes = a, e;
			case oe: return e = Ni(13, n, t, i), e.elementType = oe, e.lanes = a, e;
			case j: return e = Ni(19, n, t, i), e.elementType = j, e.lanes = a, e;
			case le:
			case de: return e = i | 32, e = Ni(30, n, t, e), e.elementType = de, e.lanes = a, e.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}, e;
			default:
				if (typeof r == "object" && r) switch (r.$$typeof) {
					case ie:
						o = 10;
						break e;
					case A:
						o = 9;
						break e;
					case ae:
						o = 11;
						break e;
					case se:
						o = 14;
						break e;
					case M:
						o = 16, r = null;
						break e;
				}
				o = 29, n = Error(s(130, e === null ? "null" : typeof e, "")), r = null;
		}
		return t = Ni(o, n, t, i), t.elementType = e, t.type = r, t.lanes = a, t;
	}
	function Ri(e, t, n, r) {
		return e = Ni(7, e, r, t), e.lanes = n, e;
	}
	function zi(e, t, n) {
		return e = Ni(6, e, null, t), e.lanes = n, e;
	}
	function Bi(e) {
		var t = Ni(18, null, null, 0);
		return t.stateNode = e, t;
	}
	function Vi(e, t, n) {
		return t = Ni(4, e.children === null ? [] : e.children, e.key, t), t.lanes = n, t.stateNode = {
			containerInfo: e.containerInfo,
			pendingChildren: null,
			implementation: e.implementation
		}, t;
	}
	var Hi = /* @__PURE__ */ new WeakMap();
	function Ui(e, t) {
		if (typeof e == "object" && e) {
			var n = Hi.get(e);
			return n === void 0 ? (t = {
				value: e,
				source: t,
				stack: Le(t)
			}, Hi.set(e, t), t) : n;
		}
		return {
			value: e,
			source: t,
			stack: Le(t)
		};
	}
	var Wi = [], Gi = 0, Ki = null, qi = 0, Ji = [], Yi = 0, Xi = null, Zi = 1, Qi = "";
	function $i(e, t) {
		Wi[Gi++] = qi, Wi[Gi++] = Ki, Ki = e, qi = t;
	}
	function ea(e, t, n) {
		Ji[Yi++] = Zi, Ji[Yi++] = Qi, Ji[Yi++] = Xi, Xi = e;
		var r = Zi;
		e = Qi;
		var i = 32 - et(r) - 1;
		r &= ~(1 << i), n += 1;
		var a = 32 - et(t) + i;
		if (30 < a) {
			var o = i - i % 5;
			a = (r & (1 << o) - 1).toString(32), r >>= o, i -= o, Zi = 1 << 32 - et(t) + i | n << i | r, Qi = a + e;
		} else Zi = 1 << a | n << i | r, Qi = e;
	}
	function ta(e) {
		e.return !== null && ($i(e, 1), ea(e, 1, 0));
	}
	function na(e) {
		for (; e === Ki;) Ki = Wi[--Gi], Wi[Gi] = null, qi = Wi[--Gi], Wi[Gi] = null;
		for (; e === Xi;) Xi = Ji[--Yi], Ji[Yi] = null, Qi = Ji[--Yi], Ji[Yi] = null, Zi = Ji[--Yi], Ji[Yi] = null;
	}
	function ra(e, t) {
		Ji[Yi++] = Zi, Ji[Yi++] = Qi, Ji[Yi++] = Xi, Zi = t.id, Qi = t.overflow, Xi = e;
	}
	var ia = null, z = null, B = !1, aa = null, oa = !1, sa = Error(s(519));
	function ca(e) {
		throw ma(Ui(Error(s(418, 1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML", "")), e)), sa;
	}
	function la(e) {
		var t = e.stateNode, n = e.type, r = e.memoizedProps;
		switch (t[Ct] = e, t[wt] = r, n) {
			case "dialog":
				Q("cancel", t), Q("close", t);
				break;
			case "iframe":
			case "object":
			case "embed":
				Q("load", t);
				break;
			case "video":
			case "audio":
				for (n = 0; n < zf.length; n++) Q(zf[n], t);
				break;
			case "source":
				Q("error", t);
				break;
			case "img":
			case "image":
			case "link":
				Q("error", t), Q("load", t);
				break;
			case "details":
				Q("toggle", t);
				break;
			case "input":
				Q("invalid", t), on(t, r.value, r.defaultValue, r.checked, r.defaultChecked, r.type, r.name, !0);
				break;
			case "select":
				Q("invalid", t);
				break;
			case "textarea": Q("invalid", t), un(t, r.value, r.defaultValue, r.children);
		}
		n = r.children, typeof n != "string" && typeof n != "number" && typeof n != "bigint" || t.textContent === "" + n || !0 === r.suppressHydrationWarning || ep(t.textContent, n) ? (r.popover != null && (Q("beforetoggle", t), Q("toggle", t)), r.onScroll != null && Q("scroll", t), r.onScrollEnd != null && Q("scrollend", t), r.onClick != null && (t.onclick = yn), t = !0) : t = !1, t || ca(e, !0);
	}
	function ua(e) {
		for (ia = e.return; ia;) switch (ia.tag) {
			case 5:
			case 31:
			case 13:
				oa = !1;
				return;
			case 27:
			case 3:
				oa = !0;
				return;
			default: ia = ia.return;
		}
	}
	function da(e) {
		if (e !== ia) return !1;
		if (!B) return ua(e), B = !0, !1;
		var t = e.tag, n;
		if ((n = t !== 3 && t !== 27) && ((n = t === 5) && (n = e.type, n = n === "form" || n === "button" || pp(e.type, e.memoizedProps)), n = !n), n && z && ca(e), ua(e), t === 13) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(s(317));
			z = dm(e);
		} else if (t === 31) {
			if (e = e.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(s(317));
			z = dm(e);
		} else t === 27 ? (t = z, Sp(e.type) ? (e = um, um = null, z = e) : z = t) : z = ia ? lm(e.stateNode.nextSibling) : null;
		return !0;
	}
	function fa() {
		z = ia = null, B = !1;
	}
	function pa() {
		var e = aa;
		return e !== null && (fd === null ? fd = e : fd.push.apply(fd, e), aa = null), e;
	}
	function ma(e) {
		aa === null ? aa = [e] : aa.push(e);
	}
	var ha = xe(null), ga = null, _a = null;
	function va(e, t, n) {
		F(ha, t._currentValue), t._currentValue = n;
	}
	function ya(e) {
		e._currentValue = ha.current, Se(ha);
	}
	function ba(e, t, n) {
		for (; e !== null;) {
			var r = e.alternate;
			if ((e.childLanes & t) === t ? r !== null && (r.childLanes & t) !== t && (r.childLanes |= t) : (e.childLanes |= t, r !== null && (r.childLanes |= t)), e === n) break;
			e = e.return;
		}
	}
	function xa(e, t, n, r) {
		var i = e.child;
		for (i !== null && (i.return = e); i !== null;) {
			var a = i.dependencies;
			if (a !== null) {
				var o = i.child;
				a = a.firstContext;
				e: for (; a !== null;) {
					var c = a;
					a = i;
					for (var l = 0; l < t.length; l++) if (c.context === t[l]) {
						a.lanes |= n, c = a.alternate, c !== null && (c.lanes |= n), ba(a.return, n, e), r || (o = null);
						break e;
					}
					a = c.next;
				}
			} else if (i.tag === 18) {
				if (o = i.return, o === null) throw Error(s(341));
				o.lanes |= n, a = o.alternate, a !== null && (a.lanes |= n), ba(o, n, e), o = null;
			} else i.tag === 13 && i.memoizedState !== null && i.memoizedState.dehydrated === null ? (i.lanes |= n, o = i.alternate, o !== null && (o.lanes |= n), ba(i.return, n, e), o = i.child, o = o === null ? null : o.sibling) : o = i.child;
			if (o !== null) o.return = i;
			else for (o = i; o !== null;) {
				if (o === e) {
					o = null;
					break;
				}
				if (i = o.sibling, i !== null) {
					i.return = o.return, o = i;
					break;
				}
				o = o.return;
			}
			i = o;
		}
	}
	function Sa(e, t, n, r) {
		e = null;
		for (var i = t, a = !1; i !== null;) {
			if (!a) {
				if (i.flags & 524288) a = !0;
				else if (i.flags & 262144) break;
			}
			if (i.tag === 10) {
				var o = i.alternate;
				if (o === null) throw Error(s(387));
				if (o = o.memoizedProps, o !== null) {
					var c = i.type;
					Hr(i.pendingProps.value, o.value) || (e === null ? e = [c] : e.push(c));
				}
			} else if (i === Ee.current) {
				if (o = i.alternate, o === null) throw Error(s(387));
				o.memoizedState.memoizedState !== i.memoizedState.memoizedState && (e === null ? e = [sh] : e.push(sh));
			}
			i = i.return;
		}
		return e !== null && xa(t, e, n, r), t.flags |= 262144, e !== null;
	}
	function Ca(e) {
		for (e = e.firstContext; e !== null;) {
			if (!Hr(e.context._currentValue, e.memoizedValue)) return !0;
			e = e.next;
		}
		return !1;
	}
	function wa(e) {
		ga = e, _a = null, e = e.dependencies, e !== null && (e.firstContext = null);
	}
	function Ta(e) {
		return Da(ga, e);
	}
	function Ea(e, t) {
		return ga === null && wa(e), Da(e, t);
	}
	function Da(e, t) {
		var n = t._currentValue;
		if (t = {
			context: t,
			memoizedValue: n,
			next: null
		}, _a === null) {
			if (e === null) throw Error(s(308));
			_a = t, e.dependencies = {
				lanes: 0,
				firstContext: t
			}, e.flags |= 524288;
		} else _a = _a.next = t;
		return n;
	}
	var Oa = typeof AbortController < "u" ? AbortController : function() {
		var e = [], t = this.signal = {
			aborted: !1,
			addEventListener: function(t, n) {
				e.push(n);
			}
		};
		this.abort = function() {
			t.aborted = !0, e.forEach(function(e) {
				return e();
			});
		};
	}, ka = t.unstable_scheduleCallback, Aa = t.unstable_NormalPriority, ja = {
		$$typeof: ie,
		Consumer: null,
		Provider: null,
		_currentValue: null,
		_currentValue2: null,
		_threadCount: 0
	};
	function Ma() {
		return {
			controller: new Oa(),
			data: /* @__PURE__ */ new Map(),
			refCount: 0
		};
	}
	function Na(e) {
		e.refCount--, e.refCount === 0 && ka(Aa, function() {
			e.controller.abort();
		});
	}
	function Pa(e, t) {
		if (e.pendingLanes & 4194048) {
			var n = e.transitionTypes;
			for (n === null && (n = e.transitionTypes = []), e = 0; e < t.length; e++) {
				var r = t[e];
				n.indexOf(r) === -1 && n.push(r);
			}
		}
	}
	var Fa = null;
	function Ia(e) {
		var t = e.transitionTypes;
		return e.transitionTypes = null, t;
	}
	var La = null, Ra = 0, za = 0, Ba = null;
	function Va(e, t) {
		if (La === null) {
			var n = La = [];
			Ra = 0, za = Pf(), Ba = {
				status: "pending",
				value: void 0,
				then: function(e) {
					n.push(e);
				}
			};
		}
		return Ra++, t.then(Ha, Ha), t;
	}
	function Ha() {
		if (--Ra === 0 && (Fa = null, La !== null)) {
			Ba !== null && (Ba.status = "fulfilled");
			var e = La;
			La = null, za = 0, Ba = null;
			for (var t = 0; t < e.length; t++) (0, e[t])();
		}
	}
	function Ua(e, t) {
		var n = [], r = {
			status: "pending",
			value: null,
			reason: null,
			then: function(e) {
				n.push(e);
			}
		};
		return e.then(function() {
			r.status = "fulfilled", r.value = t;
			for (var e = 0; e < n.length; e++) (0, n[e])(t);
		}, function(e) {
			for (r.status = "rejected", r.reason = e, e = 0; e < n.length; e++) (0, n[e])(void 0);
		}), r;
	}
	var Wa = N.S;
	N.S = function(e, t) {
		if (hd = Ue(), typeof t == "object" && t && typeof t.then == "function" && Va(e, t), Fa !== null) for (var n = bf; n !== null;) Pa(n, Fa), n = n.next;
		if (n = e.types, n !== null) {
			for (var r = bf; r !== null;) Pa(r, n), r = r.next;
			if (za !== 0) {
				r = Fa, r === null && (r = Fa = []);
				for (var i = 0; i < n.length; i++) {
					var a = n[i];
					r.indexOf(a) === -1 && r.push(a);
				}
			}
		}
		Wa !== null && Wa(e, t);
	};
	var Ga = xe(null);
	function Ka() {
		var e = Ga.current;
		return e === null ? q.pooledCache : e;
	}
	function qa(e, t) {
		t === null ? F(Ga, Ga.current) : F(Ga, t.pool);
	}
	function Ja() {
		var e = Ka();
		return e === null ? null : {
			parent: ja._currentValue,
			pool: e
		};
	}
	var Ya = Error(s(460)), Xa = Error(s(474)), Za = Error(s(542)), Qa = { then: function() {} };
	function $a(e) {
		return e = e.status, e === "fulfilled" || e === "rejected";
	}
	function eo(e, t, n) {
		switch (n = e[n], n === void 0 ? e.push(t) : n !== t && (t.then(yn, yn), t = n), t.status) {
			case "fulfilled": return t.value;
			case "rejected": throw e = t.reason, io(e), e === void 0 && !("reason" in t) ? Error(s(600)) : e;
			default:
				if (typeof t.status == "string") t.then(yn, yn);
				else {
					if (e = q, e !== null && 100 < e.shellSuspendCounter) throw Error(s(482));
					e = t, e.status = "pending", e.then(function(e) {
						if (t.status === "pending") {
							var n = t;
							n.status = "fulfilled", n.value = e;
						}
					}, function(e) {
						if (t.status === "pending") {
							var n = t;
							n.status = "rejected", n.reason = e;
						}
					});
				}
				switch (t.status) {
					case "fulfilled": return t.value;
					case "rejected": throw e = t.reason, io(e), e;
				}
				throw no = t, Ya;
		}
	}
	function to(e) {
		try {
			return (0, e._init)(e._payload);
		} catch (e) {
			throw typeof e == "object" && e && typeof e.then == "function" ? (no = e, Ya) : e;
		}
	}
	var no = null;
	function ro() {
		if (no === null) throw Error(s(459));
		var e = no;
		return no = null, e;
	}
	function io(e) {
		if (e === Ya || e === Za) throw Error(s(483));
	}
	var ao = null, oo = 0;
	function so(e) {
		var t = oo;
		return oo += 1, ao === null && (ao = []), eo(ao, e, t);
	}
	function co(e, t) {
		t = t.props.ref, e.ref = t === void 0 ? null : t;
	}
	function lo(e, t) {
		throw t.$$typeof === O ? Error(s(525)) : (e = Object.prototype.toString.call(t), Error(s(31, e === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : e)));
	}
	function uo(e) {
		function t(t, n) {
			if (e) {
				var r = t.deletions;
				r === null ? (t.deletions = [n], t.flags |= 16) : r.push(n);
			}
		}
		function n(n, r) {
			if (!e) return null;
			for (; r !== null;) t(n, r), r = r.sibling;
			return null;
		}
		function r(e) {
			for (var t = /* @__PURE__ */ new Map(); e !== null;) e.key === null ? t.set(e.index, e) : t.set(e.key, e), e = e.sibling;
			return t;
		}
		function i(e, t) {
			return e = Fi(e, t), e.index = 0, e.sibling = null, e;
		}
		function a(t, n, r) {
			return t.index = r, e ? (r = t.alternate, r === null ? (t.flags |= 0x8000002, n) : (r = r.index, r < n ? (t.flags |= 2, n) : r)) : (t.flags |= 1048576, n);
		}
		function o(t) {
			return e && t.alternate === null && (t.flags |= 0x8000002), t;
		}
		function c(e, t, n, r) {
			return t === null || t.tag !== 6 ? (t = zi(n, e.mode, r), t.return = e, t) : (t = i(t, n), t.return = e, t);
		}
		function l(e, t, n, r) {
			var a = n.type;
			return a === ne ? (e = d(e, t, n.props.children, r, n.key), co(e, n), e) : t !== null && (t.elementType === a || typeof a == "object" && a && a.$$typeof === M && to(a) === t.type) ? (t = i(t, n.props), co(t, n), t.return = e, t) : (t = Li(n.type, n.key, n.props, null, e.mode, r), co(t, n), t.return = e, t);
		}
		function u(e, t, n, r) {
			return t === null || t.tag !== 4 || t.stateNode.containerInfo !== n.containerInfo || t.stateNode.implementation !== n.implementation ? (t = Vi(n, e.mode, r), t.return = e, t) : (t = i(t, n.children || []), t.return = e, t);
		}
		function d(e, t, n, r, a) {
			return t === null || t.tag !== 7 ? (t = Ri(n, e.mode, r, a), t.return = e, t) : (t = i(t, n), t.return = e, t);
		}
		function f(e, t, n) {
			if (typeof t == "string" && t !== "" || typeof t == "number" || typeof t == "bigint") return t = zi("" + t, e.mode, n), t.return = e, t;
			if (typeof t == "object" && t) {
				switch (t.$$typeof) {
					case ee: return n = Li(t.type, t.key, t.props, null, e.mode, n), co(n, t), n.return = e, n;
					case te: return t = Vi(t, e.mode, n), t.return = e, t;
					case M: return t = to(t), f(e, t, n);
				}
				if (_e(t) || me(t)) return t = Ri(t, e.mode, n, null), t.return = e, t;
				if (typeof t.then == "function") return f(e, so(t), n);
				if (t.$$typeof === ie) return f(e, Ea(e, t), n);
				lo(e, t);
			}
			return null;
		}
		function p(e, t, n, r) {
			var i = t === null ? null : t.key;
			if (typeof n == "string" && n !== "" || typeof n == "number" || typeof n == "bigint") return i === null ? c(e, t, "" + n, r) : null;
			if (typeof n == "object" && n) {
				switch (n.$$typeof) {
					case ee: return n.key === i ? l(e, t, n, r) : null;
					case te: return n.key === i ? u(e, t, n, r) : null;
					case M: return n = to(n), p(e, t, n, r);
				}
				if (_e(n) || me(n)) return i === null ? d(e, t, n, r, null) : null;
				if (typeof n.then == "function") return p(e, t, so(n), r);
				if (n.$$typeof === ie) return p(e, t, Ea(e, n), r);
				lo(e, n);
			}
			return null;
		}
		function m(e, t, n, r, i) {
			if (typeof r == "string" && r !== "" || typeof r == "number" || typeof r == "bigint") return e = e.get(n) || null, c(t, e, "" + r, i);
			if (typeof r == "object" && r) {
				switch (r.$$typeof) {
					case ee: return e = e.get(r.key === null ? n : r.key) || null, l(t, e, r, i);
					case te: return e = e.get(r.key === null ? n : r.key) || null, u(t, e, r, i);
					case M: return r = to(r), m(e, t, n, r, i);
				}
				if (_e(r) || me(r)) return e = e.get(n) || null, d(t, e, r, i, null);
				if (typeof r.then == "function") return m(e, t, n, so(r), i);
				if (r.$$typeof === ie) return m(e, t, n, Ea(t, r), i);
				lo(t, r);
			}
			return null;
		}
		function h(i, o, s, c) {
			for (var l = null, u = null, d = o, h = o = 0, g = null; d !== null && h < s.length; h++) {
				d.index > h ? (g = d, d = null) : g = d.sibling;
				var _ = p(i, d, s[h], c);
				if (_ === null) {
					d === null && (d = g);
					break;
				}
				e && d && _.alternate === null && t(i, d), o = a(_, o, h), u === null ? l = _ : u.sibling = _, u = _, d = g;
			}
			if (h === s.length) return n(i, d), B && $i(i, h), l;
			if (d === null) {
				for (; h < s.length; h++) d = f(i, s[h], c), d !== null && (o = a(d, o, h), u === null ? l = d : u.sibling = d, u = d);
				return B && $i(i, h), l;
			}
			for (d = r(d); h < s.length; h++) g = m(d, i, h, s[h], c), g !== null && (e && (_ = g.alternate, _ !== null && d.delete(_.key === null ? h : _.key)), o = a(g, o, h), u === null ? l = g : u.sibling = g, u = g);
			return e && d.forEach(function(e) {
				return t(i, e);
			}), B && $i(i, h), l;
		}
		function g(i, o, c, l) {
			if (c == null) throw Error(s(151));
			for (var u = null, d = null, h = o, g = o = 0, _ = null, v = c.next(); h !== null && !v.done; g++, v = c.next()) {
				h.index > g ? (_ = h, h = null) : _ = h.sibling;
				var y = p(i, h, v.value, l);
				if (y === null) {
					h === null && (h = _);
					break;
				}
				e && h && y.alternate === null && t(i, h), o = a(y, o, g), d === null ? u = y : d.sibling = y, d = y, h = _;
			}
			if (v.done) return n(i, h), B && $i(i, g), u;
			if (h === null) {
				for (; !v.done; g++, v = c.next()) v = f(i, v.value, l), v !== null && (o = a(v, o, g), d === null ? u = v : d.sibling = v, d = v);
				return B && $i(i, g), u;
			}
			for (h = r(h); !v.done; g++, v = c.next()) v = m(h, i, g, v.value, l), v !== null && (e && (_ = v.alternate, _ !== null && h.delete(_.key === null ? g : _.key)), o = a(v, o, g), d === null ? u = v : d.sibling = v, d = v);
			return e && h.forEach(function(e) {
				return t(i, e);
			}), B && $i(i, g), u;
		}
		function _(e, r, a, c) {
			if (typeof a == "object" && a && a.type === ne && a.key === null && a.props.ref === void 0 && (a = a.props.children), typeof a == "object" && a) {
				switch (a.$$typeof) {
					case ee:
						e: {
							for (var l = a.key; r !== null;) {
								if (r.key === l) {
									if (l = a.type, l === ne) {
										if (r.tag === 7) {
											n(e, r.sibling), c = i(r, a.props.children), co(c, a), c.return = e, e = c;
											break e;
										}
									} else if (r.elementType === l || typeof l == "object" && l && l.$$typeof === M && to(l) === r.type) {
										n(e, r.sibling), c = i(r, a.props), co(c, a), c.return = e, e = c;
										break e;
									}
									n(e, r);
									break;
								}
								t(e, r), r = r.sibling;
							}
							a.type === ne ? (c = Ri(a.props.children, e.mode, c, a.key), co(c, a), c.return = e, e = c) : (c = Li(a.type, a.key, a.props, null, e.mode, c), co(c, a), c.return = e, e = c);
						}
						return o(e);
					case te:
						e: {
							for (l = a.key; r !== null;) {
								if (r.key === l) {
									if (r.tag === 4 && r.stateNode.containerInfo === a.containerInfo && r.stateNode.implementation === a.implementation) {
										n(e, r.sibling), c = i(r, a.children || []), c.return = e, e = c;
										break e;
									}
									n(e, r);
									break;
								}
								t(e, r), r = r.sibling;
							}
							c = Vi(a, e.mode, c), c.return = e, e = c;
						}
						return o(e);
					case M: return a = to(a), _(e, r, a, c);
				}
				if (_e(a)) return h(e, r, a, c);
				if (me(a)) {
					if (l = me(a), typeof l != "function") throw Error(s(150));
					return a = l.call(a), g(e, r, a, c);
				}
				if (typeof a.then == "function") return _(e, r, so(a), c);
				if (a.$$typeof === ie) return _(e, r, Ea(e, a), c);
				lo(e, a);
			}
			return typeof a == "string" && a !== "" || typeof a == "number" || typeof a == "bigint" ? (a = "" + a, r !== null && r.tag === 6 ? (n(e, r.sibling), c = i(r, a), c.return = e, e = c) : (n(e, r), c = zi(a, e.mode, c), c.return = e, e = c), o(e)) : n(e, r);
		}
		return function(e, t, n, r) {
			try {
				oo = 0;
				var i = _(e, t, n, r);
				return ao = null, i;
			} catch (t) {
				if (t === Ya || t === Za) throw t;
				var a = Ni(29, t, null, e.mode);
				return a.lanes = r, a.return = e, a;
			}
		};
	}
	var fo = uo(!0), po = uo(!1), mo = !1;
	function ho(e) {
		e.updateQueue = {
			baseState: e.memoizedState,
			firstBaseUpdate: null,
			lastBaseUpdate: null,
			shared: {
				pending: null,
				lanes: 0,
				hiddenCallbacks: null
			},
			callbacks: null
		};
	}
	function go(e, t) {
		e = e.updateQueue, t.updateQueue === e && (t.updateQueue = {
			baseState: e.baseState,
			firstBaseUpdate: e.firstBaseUpdate,
			lastBaseUpdate: e.lastBaseUpdate,
			shared: e.shared,
			callbacks: null
		});
	}
	function _o(e) {
		return {
			lane: e,
			tag: 0,
			payload: null,
			callback: null,
			next: null
		};
	}
	function vo(e, t, n) {
		var r = e.updateQueue;
		if (r === null) return null;
		if (r = r.shared, K & 2) {
			var i = r.pending;
			return i === null ? t.next = t : (t.next = i.next, i.next = t), r.pending = t, t = Ai(e), ki(e, null, n), t;
		}
		return Ei(e, r, t, n), Ai(e);
	}
	function yo(e, t, n) {
		if (t = t.updateQueue, t !== null && (t = t.shared, n & 4194048)) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, gt(e, n);
		}
	}
	function bo(e, t) {
		var n = e.updateQueue, r = e.alternate;
		if (r !== null && (r = r.updateQueue, n === r)) {
			var i = null, a = null;
			if (n = n.firstBaseUpdate, n !== null) {
				do {
					var o = {
						lane: n.lane,
						tag: n.tag,
						payload: n.payload,
						callback: null,
						next: null
					};
					a === null ? i = a = o : a = a.next = o, n = n.next;
				} while (n !== null);
				a === null ? i = a = t : a = a.next = t;
			} else i = a = t;
			n = {
				baseState: r.baseState,
				firstBaseUpdate: i,
				lastBaseUpdate: a,
				shared: r.shared,
				callbacks: r.callbacks
			}, e.updateQueue = n;
		} else e = n.lastBaseUpdate, e === null ? n.firstBaseUpdate = t : e.next = t, n.lastBaseUpdate = t;
	}
	var xo = !1;
	function So() {
		if (xo) {
			var e = Ba;
			if (e !== null) throw e;
		}
	}
	function Co(e, t, n, r) {
		xo = !1;
		var i = e.updateQueue;
		mo = !1;
		var a = i.firstBaseUpdate, o = i.lastBaseUpdate, s = i.shared.pending;
		if (s !== null) {
			i.shared.pending = null;
			var c = s, l = c.next;
			c.next = null, o === null ? a = l : o.next = l, o = c;
			var u = e.alternate;
			u !== null && (u = u.updateQueue, s = u.lastBaseUpdate, s !== o && (s === null ? u.firstBaseUpdate = l : s.next = l, u.lastBaseUpdate = c));
		}
		if (a !== null) {
			var d = i.baseState;
			o = 0, u = l = c = null, s = a;
			do {
				var f = s.lane & -536870913, p = f !== s.lane;
				if (p ? (Y & f) === f : (r & f) === f) {
					f !== 0 && f === za && (xo = !0), u !== null && (u = u.next = {
						lane: 0,
						tag: s.tag,
						payload: s.payload,
						callback: null,
						next: null
					});
					e: {
						var m = e, h = s;
						f = t;
						var g = n;
						switch (h.tag) {
							case 1:
								if (m = h.payload, typeof m == "function") {
									d = m.call(g, d, f);
									break e;
								}
								d = m;
								break e;
							case 3: m.flags = m.flags & -65537 | 128;
							case 0:
								if (m = h.payload, f = typeof m == "function" ? m.call(g, d, f) : m, f == null) break e;
								d = D({}, d, f);
								break e;
							case 2: mo = !0;
						}
					}
					f = s.callback, f !== null && (e.flags |= 64, p && (e.flags |= 8192), p = i.callbacks, p === null ? i.callbacks = [f] : p.push(f));
				} else p = {
					lane: f,
					tag: s.tag,
					payload: s.payload,
					callback: s.callback,
					next: null
				}, u === null ? (l = u = p, c = d) : u = u.next = p, o |= f;
				if (s = s.next, s === null) {
					if (s = i.shared.pending, s === null) break;
					p = s, s = p.next, p.next = null, i.lastBaseUpdate = p, i.shared.pending = null;
				}
			} while (1);
			u === null && (c = d), i.baseState = c, i.firstBaseUpdate = l, i.lastBaseUpdate = u, a === null && (i.shared.lanes = 0), od |= o, e.lanes = o, e.memoizedState = d;
		}
	}
	function wo(e, t) {
		if (typeof e != "function") throw Error(s(191, e));
		e.call(t);
	}
	function To(e, t) {
		var n = e.callbacks;
		if (n !== null) for (e.callbacks = null, e = 0; e < n.length; e++) wo(n[e], t);
	}
	var Eo = xe(null), Do = xe(0);
	function Oo(e, t) {
		e = id, F(Do, e), F(Eo, t), id = e | t.baseLanes;
	}
	function ko() {
		F(Do, id), F(Eo, Eo.current);
	}
	function Ao() {
		id = Do.current, Se(Eo), Se(Do);
	}
	var jo = xe(null), Mo = null;
	function No(e) {
		var t = e.alternate;
		F(Ro, Ro.current & 1), F(jo, e), Mo === null && (t === null || Eo.current !== null || t.memoizedState !== null) && (Mo = e);
	}
	function Po(e) {
		F(Ro, Ro.current), F(jo, e), Mo === null && (Mo = e);
	}
	function Fo(e) {
		e.tag === 22 ? (F(Ro, Ro.current), F(jo, e), Mo === null && (Mo = e)) : Io();
	}
	function Io() {
		F(Ro, Ro.current), F(jo, jo.current);
	}
	function Lo(e) {
		Se(jo), Mo === e && (Mo = null), Se(Ro);
	}
	var Ro = xe(0);
	function zo(e, t) {
		F(jo, jo.current), F(Ro, t);
	}
	function Bo(e) {
		Se(Ro), Se(jo), Mo === e && (Mo = null);
	}
	function Vo(e) {
		for (var t = e; t !== null;) {
			if (t.tag === 13) {
				var n = t.memoizedState;
				if (n !== null && (n = n.dehydrated, n === null || om(n) || sm(n))) return t;
			} else if (t.tag === 19 && t.memoizedProps.revealOrder !== "independent") {
				if (t.flags & 128) return t;
			} else if (t.child !== null) {
				t.child.return = t, t = t.child;
				continue;
			}
			if (t === e) break;
			for (; t.sibling === null;) {
				if (t.return === null || t.return === e) return null;
				t = t.return;
			}
			t.sibling.return = t.return, t = t.sibling;
		}
		return null;
	}
	var Ho = 0, V = null, H = null, Uo = null, Wo = !1, Go = !1, Ko = !1, qo = 0, Jo = 0, Yo = null, Xo = 0;
	function Zo() {
		throw Error(s(321));
	}
	function Qo(e, t) {
		if (t === null) return !1;
		for (var n = 0; n < t.length && n < e.length; n++) if (!Hr(e[n], t[n])) return !1;
		return !0;
	}
	function $o(e, t, n, r, i, a) {
		return Ho = a, V = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, N.H = e === null || e.memoizedState === null ? gc : _c, Ko = !1, a = n(r, i), Ko = !1, Go && (a = ts(t, n, r, i)), es(e), a;
	}
	function es(e) {
		N.H = hc;
		var t = H !== null && H.next !== null;
		if (Ho = 0, Uo = H = V = null, Wo = !1, Jo = 0, Yo = null, t) throw Error(s(300));
		e === null || Pc || (e = e.dependencies, e !== null && Ca(e) && (Pc = !0));
	}
	function ts(e, t, n, r) {
		V = e;
		var i = 0;
		do {
			if (Go && (Yo = null), Jo = 0, Go = !1, 25 <= i) throw Error(s(301));
			if (i += 1, Uo = H = null, e.updateQueue != null) {
				var a = e.updateQueue;
				a.lastEffect = null, a.events = null, a.stores = null, a.memoCache != null && (a.memoCache.index = 0);
			}
			N.H = vc, a = t(n, r);
		} while (Go);
		return a;
	}
	function ns() {
		var e = N.H, t = e.useState()[0];
		return t = typeof t.then == "function" ? ls(t) : t, e = e.useState()[0], (H === null ? null : H.memoizedState) !== e && (V.flags |= 1024), t;
	}
	function rs() {
		var e = qo !== 0;
		return qo = 0, e;
	}
	function is(e, t, n) {
		t.updateQueue = e.updateQueue, t.flags &= -2053, e.lanes &= ~n;
	}
	function as(e) {
		if (Wo) {
			for (e = e.memoizedState; e !== null;) {
				var t = e.queue;
				t !== null && (t.pending = null), e = e.next;
			}
			Wo = !1;
		}
		Ho = 0, Uo = H = V = null, Go = !1, Jo = qo = 0, Yo = null;
	}
	function os() {
		var e = {
			memoizedState: null,
			baseState: null,
			baseQueue: null,
			queue: null,
			next: null
		};
		return Uo === null ? V.memoizedState = Uo = e : Uo = Uo.next = e, Uo;
	}
	function ss() {
		if (H === null) {
			var e = V.alternate;
			e = e === null ? null : e.memoizedState;
		} else e = H.next;
		var t = Uo === null ? V.memoizedState : Uo.next;
		if (t !== null) Uo = t, H = e;
		else {
			if (e === null) throw V.alternate === null ? Error(s(467)) : Error(s(310));
			H = e, e = {
				memoizedState: H.memoizedState,
				baseState: H.baseState,
				baseQueue: H.baseQueue,
				queue: H.queue,
				next: null
			}, Uo === null ? V.memoizedState = Uo = e : Uo = Uo.next = e;
		}
		return Uo;
	}
	function cs() {
		return {
			lastEffect: null,
			events: null,
			stores: null,
			memoCache: null
		};
	}
	function ls(e) {
		var t = Jo;
		return Jo += 1, Yo === null && (Yo = []), e = eo(Yo, e, t), t = V, (Uo === null ? t.memoizedState : Uo.next) === null && (t = t.alternate, N.H = t === null || t.memoizedState === null ? gc : _c), e;
	}
	function us(e) {
		if (typeof e == "object" && e) {
			if (typeof e.then == "function") return ls(e);
			if (e.$$typeof === fe) return;
			if (e.$$typeof === ie) return Ta(e);
		}
		throw Error(s(438, String(e)));
	}
	function ds(e) {
		var t = null, n = V.updateQueue;
		if (n !== null && (t = n.memoCache), t == null) {
			var r = V.alternate;
			r !== null && (r = r.updateQueue, r !== null && (r = r.memoCache, r != null && (t = {
				data: r.data.map(function(e) {
					return e.slice();
				}),
				index: 0
			})));
		}
		if (t ??= {
			data: [],
			index: 0
		}, n === null && (n = cs(), V.updateQueue = n), n.memoCache = t, n = t.data[t.index], n === void 0) for (n = t.data[t.index] = Array(e), r = 0; r < e; r++) n[r] = ue;
		return t.index++, n;
	}
	function fs(e, t) {
		return typeof t == "function" ? t(e) : t;
	}
	function ps(e) {
		return ms(ss(), H, e);
	}
	function ms(e, t, n) {
		var r = e.queue;
		if (r === null) throw Error(s(311));
		r.lastRenderedReducer = n;
		var i = e.baseQueue, a = r.pending;
		if (a !== null) {
			if (i !== null) {
				var o = i.next;
				i.next = a.next, a.next = o;
			}
			t.baseQueue = i = a, r.pending = null;
		}
		if (a = e.baseState, i === null) e.memoizedState = a;
		else {
			t = i.next;
			var c = o = null, l = null, u = t, d = !1;
			do {
				var f = u.lane & -536870913;
				if (f === u.lane ? (Ho & f) === f : (Y & f) === f) {
					var p = u.revertLane;
					if (p === 0) l !== null && (l = l.next = {
						lane: 0,
						revertLane: 0,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}), f === za && (d = !0);
					else if ((Ho & p) === p) {
						u = u.next, p === za && (d = !0);
						continue;
					} else f = {
						lane: 0,
						revertLane: u.revertLane,
						gesture: null,
						action: u.action,
						hasEagerState: u.hasEagerState,
						eagerState: u.eagerState,
						next: null
					}, l === null ? (c = l = f, o = a) : l = l.next = f, V.lanes |= p, od |= p;
					f = u.action, Ko && n(a, f), a = u.hasEagerState ? u.eagerState : n(a, f);
				} else p = {
					lane: f,
					revertLane: u.revertLane,
					gesture: u.gesture,
					action: u.action,
					hasEagerState: u.hasEagerState,
					eagerState: u.eagerState,
					next: null
				}, l === null ? (c = l = p, o = a) : l = l.next = p, V.lanes |= f, od |= f;
				u = u.next;
			} while (u !== null && u !== t);
			if (l === null ? o = a : l.next = c, !Hr(a, e.memoizedState) && (Pc = !0, d && (n = Ba, n !== null))) throw n;
			e.memoizedState = a, e.baseState = o, e.baseQueue = l, r.lastRenderedState = a;
		}
		return i === null && (r.lanes = 0), [e.memoizedState, r.dispatch];
	}
	function hs(e) {
		var t = ss(), n = t.queue;
		if (n === null) throw Error(s(311));
		n.lastRenderedReducer = e;
		var r = n.dispatch, i = n.pending, a = t.memoizedState;
		if (i !== null) {
			n.pending = null;
			var o = i = i.next;
			do
				a = e(a, o.action), o = o.next;
			while (o !== i);
			Hr(a, t.memoizedState) || (Pc = !0), t.memoizedState = a, t.baseQueue === null && (t.baseState = a), n.lastRenderedState = a;
		}
		return [a, r];
	}
	function gs(e, t, n) {
		var r = V, i = ss(), a = B;
		if (a) {
			if (n === void 0) throw Error(s(407));
			n = n();
		} else n = t();
		var o = !Hr((H || i).memoizedState, n);
		if (o && (i.memoizedState = n, Pc = !0), i = i.queue, Vs(ys.bind(null, r, i, e), [e]), e = i.getSnapshot !== t || o || Uo !== null && !!(Uo.memoizedState.tag & 1), Is(e ? 9 : 8, { destroy: void 0 }, vs.bind(null, r, i, n, t), null), e) {
			if (r.flags |= 2048, q === null) throw Error(s(349));
			a || Ho & 127 || _s(r, t, n);
		}
		return n;
	}
	function _s(e, t, n) {
		e.flags |= 16384, e = {
			getSnapshot: t,
			value: n
		}, t = V.updateQueue, t === null ? (t = cs(), V.updateQueue = t, t.stores = [e]) : (n = t.stores, n === null ? t.stores = [e] : n.push(e));
	}
	function vs(e, t, n, r) {
		t.value = n, t.getSnapshot = r, bs(t) && xs(e);
	}
	function ys(e, t, n) {
		return n(function() {
			bs(t) && xs(e);
		});
	}
	function bs(e) {
		var t = e.getSnapshot;
		e = e.value;
		try {
			var n = t();
			return !Hr(e, n);
		} catch {
			return !0;
		}
	}
	function xs(e) {
		var t = Oi(e, 2);
		t !== null && Pd(t, e, 2);
	}
	function Ss(e) {
		var t = os();
		if (typeof e == "function") {
			var n = e;
			if (e = n(), Ko) {
				$e(!0);
				try {
					n();
				} finally {
					$e(!1);
				}
			}
		}
		return t.memoizedState = t.baseState = e, t.queue = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: fs,
			lastRenderedState: e
		}, t;
	}
	function Cs(e, t, n, r) {
		return e.baseState = n, ms(e, H, typeof r == "function" ? r : fs);
	}
	function ws(e, t, n, r, i) {
		if (fc(e)) throw Error(s(485));
		if (e = t.action, e !== null) {
			var a = {
				payload: i,
				action: e,
				next: null,
				isTransition: !0,
				status: "pending",
				value: null,
				reason: null,
				listeners: [],
				then: function(e) {
					a.listeners.push(e);
				}
			};
			N.T === null ? a.isTransition = !1 : n(!0), r(a), n = t.pending, n === null ? (a.next = t.pending = a, Ts(t, a)) : (a.next = n.next, t.pending = n.next = a);
		}
	}
	function Ts(e, t) {
		var n = t.action, r = t.payload, i = e.state;
		if (t.isTransition) {
			var a = N.T, o = {};
			o.types = a === null ? null : a.types, N.T = o;
			try {
				var s = n(i, r), c = N.S;
				c !== null && c(o, s), Es(e, t, s);
			} catch (n) {
				Os(e, t, n);
			} finally {
				a !== null && o.types !== null && (a.types = o.types), N.T = a;
			}
		} else try {
			a = n(i, r), Es(e, t, a);
		} catch (n) {
			Os(e, t, n);
		}
	}
	function Es(e, t, n) {
		typeof n == "object" && n && typeof n.then == "function" ? n.then(function(n) {
			Ds(e, t, n);
		}, function(n) {
			return Os(e, t, n);
		}) : Ds(e, t, n);
	}
	function Ds(e, t, n) {
		t.status = "fulfilled", t.value = n, ks(t), e.state = n, t = e.pending, t !== null && (n = t.next, n === t ? e.pending = null : (n = n.next, t.next = n, Ts(e, n)));
	}
	function Os(e, t, n) {
		var r = e.pending;
		if (e.pending = null, r !== null) {
			r = r.next;
			do
				t.status = "rejected", t.reason = n, ks(t), t = t.next;
			while (t !== r);
		}
		e.action = null;
	}
	function ks(e) {
		e = e.listeners;
		for (var t = 0; t < e.length; t++) (0, e[t])();
	}
	function As(e, t) {
		return t;
	}
	function js(e, t) {
		if (B) {
			var n = q.formState;
			if (n !== null) {
				e: {
					var r = V;
					if (B) {
						if (z) {
							t: {
								for (var i = z, a = oa; i.nodeType !== 8;) if (!a || (i = lm(i.nextSibling), i === null)) {
									i = null;
									break t;
								}
								a = i.data, i = a === "F!" || a === "F" ? i : null;
							}
							if (i) {
								z = lm(i.nextSibling), r = i.data === "F!";
								break e;
							}
						}
						ca(r);
					}
					r = !1;
				}
				r && (t = n[0]);
			}
		}
		return n = os(), n.memoizedState = n.baseState = t, r = {
			pending: null,
			lanes: 0,
			dispatch: null,
			lastRenderedReducer: As,
			lastRenderedState: t
		}, n.queue = r, n = lc.bind(null, V, r), r.dispatch = n, r = Ss(!1), a = dc.bind(null, V, !1, r.queue), r = os(), i = {
			state: t,
			dispatch: null,
			action: e,
			pending: null
		}, r.queue = i, n = ws.bind(null, V, i, a, n), i.dispatch = n, r.memoizedState = e, [
			t,
			n,
			!1
		];
	}
	function Ms(e) {
		return Ns(ss(), H, e);
	}
	function Ns(e, t, n) {
		if (t = ms(e, t, As)[0], e = ps(fs)[0], typeof t == "object" && t && typeof t.then == "function") try {
			var r = ls(t);
		} catch (e) {
			throw e === Ya ? Za : e;
		}
		else r = t;
		t = ss();
		var i = t.queue, a = i.dispatch;
		return n !== t.memoizedState && (V.flags |= 2048, Is(9, { destroy: void 0 }, Ps.bind(null, i, n), null)), [
			r,
			a,
			e
		];
	}
	function Ps(e, t) {
		e.action = t;
	}
	function Fs(e) {
		var t = ss(), n = H;
		if (n !== null) return Ns(t, n, e);
		ss(), t = t.memoizedState, n = ss();
		var r = n.queue.dispatch;
		return n.memoizedState = e, [
			t,
			r,
			!1
		];
	}
	function Is(e, t, n, r) {
		return e = {
			tag: e,
			create: n,
			deps: r,
			inst: t,
			next: null
		}, t = V.updateQueue, t === null && (t = cs(), V.updateQueue = t), n = t.lastEffect, n === null ? t.lastEffect = e.next = e : (r = n.next, n.next = e, e.next = r, t.lastEffect = e), e;
	}
	function Ls() {
		return ss().memoizedState;
	}
	function Rs(e, t, n, r) {
		var i = os();
		V.flags |= e, i.memoizedState = Is(1 | t, { destroy: void 0 }, n, r === void 0 ? null : r);
	}
	function zs(e, t, n, r) {
		var i = ss();
		r = r === void 0 ? null : r;
		var a = i.memoizedState.inst;
		H !== null && r !== null && Qo(r, H.memoizedState.deps) ? i.memoizedState = Is(t, a, n, r) : (V.flags |= e, i.memoizedState = Is(1 | t, a, n, r));
	}
	function Bs(e, t) {
		Rs(8390656, 8, e, t);
	}
	function Vs(e, t) {
		zs(2048, 8, e, t);
	}
	function Hs(e) {
		V.flags |= 4;
		var t = V.updateQueue;
		if (t === null) t = cs(), V.updateQueue = t, t.events = [e];
		else {
			var n = t.events;
			n === null ? t.events = [e] : n.push(e);
		}
	}
	function Us(e) {
		var t = ss().memoizedState;
		return Hs({
			ref: t,
			nextImpl: e
		}), function() {
			if (K & 2) throw Error(s(440));
			return t.impl.apply(void 0, arguments);
		};
	}
	function Ws(e, t) {
		return zs(4, 2, e, t);
	}
	function Gs(e, t) {
		return zs(4, 4, e, t);
	}
	function Ks(e, t) {
		if (typeof t == "function") {
			e = e();
			var n = t(e);
			return function() {
				typeof n == "function" ? n() : t(null);
			};
		}
		if (t != null) return e = e(), t.current = e, function() {
			t.current = null;
		};
	}
	function qs(e, t, n) {
		n = n == null ? null : n.concat([e]), zs(4, 4, Ks.bind(null, t, e), n);
	}
	function Js() {}
	function Ys(e, t) {
		var n = ss();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		return t !== null && Qo(t, r[1]) ? r[0] : (n.memoizedState = [e, t], e);
	}
	function Xs(e, t) {
		var n = ss();
		t = t === void 0 ? null : t;
		var r = n.memoizedState;
		if (t !== null && Qo(t, r[1])) return r[0];
		if (r = e(), Ko) {
			$e(!0);
			try {
				e();
			} finally {
				$e(!1);
			}
		}
		return n.memoizedState = [r, t], r;
	}
	function Zs(e, t, n) {
		return n === void 0 || Ho & 0x40000000 && !(Y & 261930) ? e.memoizedState = t : (e.memoizedState = n, e = Md(), V.lanes |= e, od |= e, n);
	}
	function Qs(e, t, n, r) {
		return Hr(n, t) ? n : Eo.current === null ? !(Ho & 106) || Ho & 0x40000000 && !(Y & 261930) ? (Pc = !0, e.memoizedState = n) : (e = Md(), V.lanes |= e, od |= e, t) : (e = Zs(e, n, r), Hr(e, t) || (Pc = !0), e);
	}
	function $s(e, t, n, r, i) {
		var a = P.p;
		P.p = a !== 0 && 8 > a ? a : 8;
		var o = N.T, s = {};
		s.types = o === null ? null : o.types, N.T = s, dc(e, !1, t, n);
		try {
			var c = i(), l = N.S;
			l !== null && l(s, c), typeof c == "object" && c && typeof c.then == "function" ? uc(e, t, Ua(c, r), jd(e)) : uc(e, t, r, jd(e));
		} catch (n) {
			uc(e, t, {
				then: function() {},
				status: "rejected",
				reason: n
			}, jd());
		} finally {
			P.p = a, o !== null && s.types !== null && (o.types = s.types), N.T = o;
		}
	}
	function ec() {}
	function tc(e, t, n, r) {
		if (e.tag !== 5) throw Error(s(476));
		$s(e, nc(e).queue, t, ve, n === null ? ec : function() {
			return rc(e), n(r);
		});
	}
	function nc(e) {
		var t = e.memoizedState;
		if (t !== null) return t;
		t = {
			memoizedState: ve,
			baseState: ve,
			baseQueue: null,
			queue: {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: fs,
				lastRenderedState: ve
			},
			next: null
		};
		var n = {};
		return t.next = {
			memoizedState: n,
			baseState: n,
			baseQueue: null,
			queue: {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: fs,
				lastRenderedState: n
			},
			next: null
		}, e.memoizedState = t, e = e.alternate, e !== null && (e.memoizedState = t), t;
	}
	function rc(e) {
		var t = nc(e);
		t.next === null && (t = e.alternate.memoizedState), uc(e, t.next.queue, {}, jd());
	}
	function ic() {
		return Ta(sh);
	}
	function ac() {
		return ss().memoizedState;
	}
	function oc() {
		return ss().memoizedState;
	}
	function sc(e) {
		for (var t = e.return; t !== null;) {
			switch (t.tag) {
				case 24:
				case 3:
					var n = jd();
					e = _o(n);
					var r = vo(t, e, n);
					r !== null && (Pd(r, t, n), yo(r, t, n)), t = { cache: Ma() }, e.payload = t;
					return;
			}
			t = t.return;
		}
	}
	function cc(e, t, n) {
		var r = jd();
		n = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, fc(e) ? pc(t, n) : (n = Di(e, t, n, r), n !== null && (Pd(n, e, r), mc(n, t, r)));
	}
	function lc(e, t, n) {
		uc(e, t, n, jd());
	}
	function uc(e, t, n, r) {
		var i = {
			lane: r,
			revertLane: 0,
			gesture: null,
			action: n,
			hasEagerState: !1,
			eagerState: null,
			next: null
		};
		if (fc(e)) pc(t, i);
		else {
			var a = e.alternate;
			if (e.lanes === 0 && (a === null || a.lanes === 0) && (a = t.lastRenderedReducer, a !== null)) try {
				var o = t.lastRenderedState, s = a(o, n);
				if (i.hasEagerState = !0, i.eagerState = s, Hr(s, o)) return Ei(e, t, i, 0), q === null && Ti(), !1;
			} catch {}
			if (n = Di(e, t, i, r), n !== null) return Pd(n, e, r), mc(n, t, r), !0;
		}
		return !1;
	}
	function dc(e, t, n, r) {
		if (r = {
			lane: 2,
			revertLane: Pf(),
			gesture: null,
			action: r,
			hasEagerState: !1,
			eagerState: null,
			next: null
		}, fc(e)) {
			if (t) throw Error(s(479));
		} else t = Di(e, n, r, 2), t !== null && Pd(t, e, 2);
	}
	function fc(e) {
		var t = e.alternate;
		return e === V || t !== null && t === V;
	}
	function pc(e, t) {
		Go = Wo = !0;
		var n = e.pending;
		n === null ? t.next = t : (t.next = n.next, n.next = t), e.pending = t;
	}
	function mc(e, t, n) {
		if (n & 4194048) {
			var r = t.lanes;
			r &= e.pendingLanes, n |= r, t.lanes = n, gt(e, n);
		}
	}
	var hc = {
		readContext: Ta,
		use: us,
		useCallback: Zo,
		useContext: Zo,
		useEffect: Zo,
		useImperativeHandle: Zo,
		useLayoutEffect: Zo,
		useInsertionEffect: Zo,
		useMemo: Zo,
		useReducer: Zo,
		useRef: Zo,
		useState: Zo,
		useDebugValue: Zo,
		useDeferredValue: Zo,
		useTransition: Zo,
		useSyncExternalStore: Zo,
		useId: Zo,
		useHostTransitionStatus: Zo,
		useFormState: Zo,
		useActionState: Zo,
		useOptimistic: Zo,
		useMemoCache: Zo,
		useCacheRefresh: Zo,
		useEffectEvent: Zo
	}, gc = {
		readContext: Ta,
		use: us,
		useCallback: function(e, t) {
			return os().memoizedState = [e, t === void 0 ? null : t], e;
		},
		useContext: Ta,
		useEffect: Bs,
		useImperativeHandle: function(e, t, n) {
			n = n == null ? null : n.concat([e]), Rs(4194308, 4, Ks.bind(null, t, e), n);
		},
		useLayoutEffect: function(e, t) {
			return Rs(4194308, 4, e, t);
		},
		useInsertionEffect: function(e, t) {
			Rs(4, 2, e, t);
		},
		useMemo: function(e, t) {
			var n = os();
			t = t === void 0 ? null : t;
			var r = e();
			if (Ko) {
				$e(!0);
				try {
					e();
				} finally {
					$e(!1);
				}
			}
			return n.memoizedState = [r, t], r;
		},
		useReducer: function(e, t, n) {
			var r = os();
			if (n !== void 0) {
				var i = n(t);
				if (Ko) {
					$e(!0);
					try {
						n(t);
					} finally {
						$e(!1);
					}
				}
			} else i = t;
			return r.memoizedState = r.baseState = i, e = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: e,
				lastRenderedState: i
			}, r.queue = e, e = e.dispatch = cc.bind(null, V, e), [r.memoizedState, e];
		},
		useRef: function(e) {
			var t = os();
			return e = { current: e }, t.memoizedState = e;
		},
		useState: function(e) {
			e = Ss(e);
			var t = e.queue, n = lc.bind(null, V, t);
			return t.dispatch = n, [e.memoizedState, n];
		},
		useDebugValue: Js,
		useDeferredValue: function(e, t) {
			return Zs(os(), e, t);
		},
		useTransition: function() {
			var e = Ss(!1);
			return e = $s.bind(null, V, e.queue, !0, !1), os().memoizedState = e, [!1, e];
		},
		useSyncExternalStore: function(e, t, n) {
			var r = V, i = os();
			if (B) {
				if (n === void 0) throw Error(s(407));
				n = n();
			} else {
				if (n = t(), q === null) throw Error(s(349));
				Y & 127 || _s(r, t, n);
			}
			i.memoizedState = n;
			var a = {
				value: n,
				getSnapshot: t
			};
			return i.queue = a, Bs(ys.bind(null, r, a, e), [e]), r.flags |= 2048, Is(9, { destroy: void 0 }, vs.bind(null, r, a, n, t), null), n;
		},
		useId: function() {
			var e = os(), t = q.identifierPrefix;
			if (B) {
				var n = Qi, r = Zi;
				n = (r & ~(1 << 32 - et(r) - 1)).toString(32) + n, t = "_" + t + "R_" + n, n = qo++, 0 < n && (t += "H" + n.toString(32)), t += "_";
			} else n = Xo++, t = "_" + t + "r_" + n.toString(32) + "_";
			return e.memoizedState = t;
		},
		useHostTransitionStatus: ic,
		useFormState: js,
		useActionState: js,
		useOptimistic: function(e) {
			var t = os();
			t.memoizedState = t.baseState = e;
			var n = {
				pending: null,
				lanes: 0,
				dispatch: null,
				lastRenderedReducer: null,
				lastRenderedState: null
			};
			return t.queue = n, t = dc.bind(null, V, !0, n), n.dispatch = t, [e, t];
		},
		useMemoCache: ds,
		useCacheRefresh: function() {
			return os().memoizedState = sc.bind(null, V);
		},
		useEffectEvent: function(e) {
			var t = os(), n = { impl: e };
			return t.memoizedState = n, function() {
				if (K & 2) throw Error(s(440));
				return n.impl.apply(void 0, arguments);
			};
		}
	}, _c = {
		readContext: Ta,
		use: us,
		useCallback: Ys,
		useContext: Ta,
		useEffect: Vs,
		useImperativeHandle: qs,
		useInsertionEffect: Ws,
		useLayoutEffect: Gs,
		useMemo: Xs,
		useReducer: ps,
		useRef: Ls,
		useState: function() {
			return ps(fs);
		},
		useDebugValue: Js,
		useDeferredValue: function(e, t) {
			return Qs(ss(), H.memoizedState, e, t);
		},
		useTransition: function() {
			var e = ps(fs)[0], t = ss().memoizedState;
			return [typeof e == "boolean" ? e : ls(e), t];
		},
		useSyncExternalStore: gs,
		useId: ac,
		useHostTransitionStatus: ic,
		useFormState: Ms,
		useActionState: Ms,
		useOptimistic: function(e, t) {
			return Cs(ss(), H, e, t);
		},
		useMemoCache: ds,
		useCacheRefresh: oc,
		useEffectEvent: Us
	}, vc = {
		readContext: Ta,
		use: us,
		useCallback: Ys,
		useContext: Ta,
		useEffect: Vs,
		useImperativeHandle: qs,
		useInsertionEffect: Ws,
		useLayoutEffect: Gs,
		useMemo: Xs,
		useReducer: hs,
		useRef: Ls,
		useState: function() {
			return hs(fs);
		},
		useDebugValue: Js,
		useDeferredValue: function(e, t) {
			var n = ss();
			return H === null ? Zs(n, e, t) : Qs(n, H.memoizedState, e, t);
		},
		useTransition: function() {
			var e = hs(fs)[0], t = ss().memoizedState;
			return [typeof e == "boolean" ? e : ls(e), t];
		},
		useSyncExternalStore: gs,
		useId: ac,
		useHostTransitionStatus: ic,
		useFormState: Fs,
		useActionState: Fs,
		useOptimistic: function(e, t) {
			var n = ss();
			return H === null ? (n.baseState = e, [e, n.queue.dispatch]) : Cs(n, H, e, t);
		},
		useMemoCache: ds,
		useCacheRefresh: oc,
		useEffectEvent: Us
	};
	function yc(e, t, n, r) {
		t = e.memoizedState, n = n(r, t), n = n == null ? t : D({}, t, n), e.memoizedState = n, e.lanes === 0 && (e.updateQueue.baseState = n);
	}
	var bc = {
		enqueueSetState: function(e, t, n) {
			e = e._reactInternals;
			var r = jd(), i = _o(r);
			i.payload = t, n != null && (i.callback = n), t = vo(e, i, r), t !== null && (Pd(t, e, r), yo(t, e, r));
		},
		enqueueReplaceState: function(e, t, n) {
			e = e._reactInternals;
			var r = jd(), i = _o(r);
			i.tag = 1, i.payload = t, n != null && (i.callback = n), t = vo(e, i, r), t !== null && (Pd(t, e, r), yo(t, e, r));
		},
		enqueueForceUpdate: function(e, t) {
			e = e._reactInternals;
			var n = jd(), r = _o(n);
			r.tag = 2, t != null && (r.callback = t), t = vo(e, r, n), t !== null && (Pd(t, e, n), yo(t, e, n));
		}
	};
	function xc(e, t, n, r, i, a, o) {
		return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(r, a, o) : t.prototype && t.prototype.isPureReactComponent ? !Ur(n, r) || !Ur(i, a) : !0;
	}
	function Sc(e, t, n, r) {
		e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(n, r), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(n, r), t.state !== e && bc.enqueueReplaceState(t, t.state, null);
	}
	function Cc(e, t) {
		var n = t;
		if ("ref" in t) for (var r in n = {}, t) r !== "ref" && (n[r] = t[r]);
		if (e = e.defaultProps) for (var i in n === t && (n = D({}, n)), e) n[i] === void 0 && (n[i] = e[i]);
		return n;
	}
	function wc(e) {
		xi(e);
	}
	function Tc(e) {
		console.error(e);
	}
	function Ec(e) {
		xi(e);
	}
	function Dc(e, t) {
		try {
			(0, e.onUncaughtError)(t.value, { componentStack: t.stack });
		} catch (e) {
			setTimeout(function() {
				throw e;
			});
		}
	}
	function Oc(e, t, n) {
		try {
			(0, e.onCaughtError)(n.value, {
				componentStack: n.stack,
				errorBoundary: t.tag === 1 ? t.stateNode : null
			});
		} catch (e) {
			setTimeout(function() {
				throw e;
			});
		}
	}
	function kc(e, t, n) {
		return n = _o(n), n.tag = 3, n.payload = { element: null }, n.callback = function() {
			Dc(e, t);
		}, n;
	}
	function Ac(e) {
		return e = _o(e), e.tag = 3, e;
	}
	function jc(e, t, n, r) {
		var i = n.type.getDerivedStateFromError;
		if (typeof i == "function") {
			var a = r.value;
			e.payload = function() {
				return i(a);
			}, e.callback = function() {
				Oc(t, n, r);
			};
		}
		var o = n.stateNode;
		o !== null && typeof o.componentDidCatch == "function" && (e.callback = function() {
			Oc(t, n, r), typeof i != "function" && (vd === null ? vd = /* @__PURE__ */ new Set([this]) : vd.add(this));
			var e = r.stack;
			this.componentDidCatch(r.value, { componentStack: e === null ? "" : e });
		});
	}
	function Mc(e, t, n, r, i) {
		if (n.flags |= 32768, typeof r == "object" && r && typeof r.then == "function") {
			if (t = n.alternate, t !== null && Sa(t, n, i, !0), n = jo.current, n !== null) {
				switch (n.tag) {
					case 31:
					case 13:
					case 19: return Mo === null ? Kd() : n.alternate === null && ad === 0 && (ad = 3), n.flags &= -257, n.flags |= 65536, n.lanes = i, r === Qa ? n.flags |= 16384 : (t = n.updateQueue, t === null ? n.updateQueue = /* @__PURE__ */ new Set([r]) : t.add(r), mf(e, r, i)), !1;
					case 22: return n.flags |= 65536, r === Qa ? n.flags |= 16384 : (t = n.updateQueue, t === null ? (t = {
						transitions: null,
						markerInstances: null,
						retryQueue: /* @__PURE__ */ new Set([r])
					}, n.updateQueue = t) : (n = t.retryQueue, n === null ? t.retryQueue = /* @__PURE__ */ new Set([r]) : n.add(r)), mf(e, r, i)), !1;
				}
				throw Error(s(435, n.tag));
			}
			return mf(e, r, i), Kd(), !1;
		}
		if (B) return t = jo.current, t === null ? (r !== sa && (t = Error(s(423), { cause: r }), ma(Ui(t, n))), e = e.current.alternate, e.flags |= 65536, i &= -i, e.lanes |= i, r = Ui(r, n), i = kc(e.stateNode, r, i), bo(e, i), ad !== 4 && (ad = 2)) : (!(t.flags & 65536) && (t.flags |= 256), t.flags |= 65536, t.lanes = i, r !== sa && (e = Error(s(422), { cause: r }), ma(Ui(e, n)))), !1;
		var a = Error(s(520), { cause: r });
		if (a = Ui(a, n), dd === null ? dd = [a] : dd.push(a), ad !== 4 && (ad = 2), t === null) return !0;
		r = Ui(r, n), n = t;
		do {
			switch (n.tag) {
				case 3: return n.flags |= 65536, e = i & -i, n.lanes |= e, e = kc(n.stateNode, r, e), bo(n, e), !1;
				case 1:
					if (t = n.type, a = n.stateNode, !(n.flags & 128) && (typeof t.getDerivedStateFromError == "function" || a !== null && typeof a.componentDidCatch == "function" && (vd === null || !vd.has(a)))) return n.flags |= 65536, i &= -i, n.lanes |= i, i = Ac(i), jc(i, e, n, r), bo(n, i), !1;
					break;
				case 22: if (n.memoizedState !== null) return n.flags |= 65536, !1;
			}
			n = n.return;
		} while (n !== null);
		return !1;
	}
	var Nc = Error(s(461)), Pc = !1;
	function Fc(e, t, n, r) {
		t.child = e === null ? po(t, null, n, r) : fo(t, e.child, n, r);
	}
	function Ic(e, t, n, r, i) {
		n = n.render;
		var a = t.ref;
		if ("ref" in r) {
			var o = {};
			for (var s in r) s !== "ref" && (o[s] = r[s]);
		} else o = r;
		return wa(t), r = $o(e, t, n, o, a, i), s = rs(), e !== null && !Pc ? (is(e, t, i), ul(e, t, i)) : (B && s && ta(t), t.flags |= 1, Fc(e, t, r, i), t.child);
	}
	function Lc(e, t, n, r, i) {
		if (e === null) {
			var a = n.type;
			return typeof a == "function" && !Pi(a) && a.defaultProps === void 0 && n.compare === null ? (t.tag = 15, t.type = a, Rc(e, t, a, r, i)) : (e = Li(n.type, null, r, t, t.mode, i), e.ref = t.ref, e.return = t, t.child = e);
		}
		if (a = e.child, !dl(e, i)) {
			var o = a.memoizedProps;
			if (n = n.compare, n = n === null ? Ur : n, n(o, r) && e.ref === t.ref) return ul(e, t, i);
		}
		return t.flags |= 1, e = Fi(a, r), e.ref = t.ref, e.return = t, t.child = e;
	}
	function Rc(e, t, n, r, i) {
		if (e !== null) {
			var a = e.memoizedProps;
			if (Ur(a, r) && e.ref === t.ref) {
				if (Pc = !1, t.pendingProps = r = a, dl(e, i)) e.flags & 131072 && (Pc = !0);
				else return t.lanes = e.lanes, ul(e, t, i);
			}
		}
		return Kc(e, t, n, r, i);
	}
	function zc(e, t, n, r) {
		var i = r.children, a = e === null ? null : e.memoizedState;
		if (e === null && t.stateNode === null && (t.stateNode = {
			_visibility: 1,
			_pendingMarkers: null,
			_retryCache: null,
			_transitions: null
		}), r.mode === "hidden") {
			if (t.flags & 128) {
				if (a = a === null ? n : a.baseLanes | n, e !== null) {
					for (r = t.child = e.child, i = 0; r !== null;) i = i | r.lanes | r.childLanes, r = r.sibling;
					r = i & ~a;
				} else r = 0, t.child = null;
				return Vc(e, t, a, n, r);
			}
			if (n & 536870912) t.memoizedState = {
				baseLanes: 0,
				cachePool: null
			}, e !== null && qa(t, a === null ? null : a.cachePool), a === null ? ko() : Oo(t, a), Fo(t);
			else return r = t.lanes = 536870912, Vc(e, t, a === null ? n : a.baseLanes | n, n, r);
		} else a === null ? (e !== null && qa(t, null), ko(), Io()) : (qa(t, a.cachePool), Oo(t, a), Io(), t.memoizedState = null);
		return Fc(e, t, i, n), t.child;
	}
	function Bc(e, t) {
		return e !== null && e.tag === 22 || t.stateNode !== null || (t.stateNode = {
			_visibility: 1,
			_pendingMarkers: null,
			_retryCache: null,
			_transitions: null
		}), t.sibling;
	}
	function Vc(e, t, n, r, i) {
		var a = Ka();
		return a = a === null ? null : {
			parent: ja._currentValue,
			pool: a
		}, t.memoizedState = {
			baseLanes: n,
			cachePool: a
		}, e !== null && qa(t, null), ko(), Fo(t), e !== null && Sa(e, t, r, !0), t.childLanes = i, null;
	}
	function Hc(e, t) {
		return t = tl({
			mode: t.mode,
			children: t.children
		}, e.mode), t.ref = e.ref, e.child = t, t.return = e, t;
	}
	function Uc(e, t, n) {
		return fo(t, e.child, null, n), e = Hc(t, t.pendingProps), e.flags |= 2, Lo(t), t.memoizedState = null, e;
	}
	function Wc(e, t, n) {
		var r = t.pendingProps, i = !!(t.flags & 128);
		if (t.flags &= -129, e === null) {
			if (B) {
				if (r.mode === "hidden") return e = Hc(t, r), t.lanes = 536870912, e.memoizedState = {
					baseLanes: 0,
					cachePool: null
				}, Bc(null, e);
				if (Po(t), (e = z) ? (e = am(e, oa), e = e !== null && e.data === "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Xi === null ? null : {
						id: Zi,
						overflow: Qi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = Bi(e), n.return = t, t.child = n, ia = t, z = null)) : e = null, e === null) throw ca(t);
				return t.lanes = 536870912, null;
			}
			return Hc(t, r);
		}
		var a = e.memoizedState;
		if (a !== null) {
			var o = a.dehydrated;
			if (Po(t), i) {
				if (t.flags & 256) t.flags &= -257, t = Uc(e, t, n);
				else if (t.memoizedState !== null) t.child = e.child, t.flags |= 128, t = null;
				else throw Error(s(558));
			} else if (Pc || Sa(e, t, n, !1), i = (n & e.childLanes) !== 0, Pc || i) {
				if (Eo.current === null) {
					if (r = q, r !== null && (o = _t(r, n), o !== 0 && o !== a.retryLane)) throw a.retryLane = o, Oi(e, o), Pd(r, e, o), Nc;
					Kd();
				}
				t = Uc(e, t, n);
			} else e = a.treeContext, z = lm(o.nextSibling), ia = t, B = !0, aa = null, oa = !1, e !== null && ra(t, e), t = Hc(t, r), t.flags |= 0x8001000;
			return t;
		}
		return e = Fi(e.child, {
			mode: r.mode,
			children: r.children
		}), e.ref = t.ref, t.child = e, e.return = t, e;
	}
	function Gc(e, t) {
		var n = t.ref;
		if (n === null) e !== null && e.ref !== null && (t.flags |= 4194816);
		else {
			if (typeof n != "function" && typeof n != "object") throw Error(s(284));
			(e === null || e.ref !== n) && (t.flags |= 4194816);
		}
	}
	function Kc(e, t, n, r, i) {
		return wa(t), n = $o(e, t, n, r, void 0, i), r = rs(), e !== null && !Pc ? (is(e, t, i), ul(e, t, i)) : (B && r && ta(t), t.flags |= 1, Fc(e, t, n, i), t.child);
	}
	function qc(e, t, n, r, i, a) {
		return wa(t), t.updateQueue = null, n = ts(t, r, n, i), es(e), r = rs(), e !== null && !Pc ? (is(e, t, a), ul(e, t, a)) : (B && r && ta(t), t.flags |= 1, Fc(e, t, n, a), t.child);
	}
	function Jc(e, t, n, r, i) {
		if (wa(t), t.stateNode === null) {
			var a = ji, o = n.contextType;
			typeof o == "object" && o && (a = Ta(o)), a = new n(r, a), t.memoizedState = a.state !== null && a.state !== void 0 ? a.state : null, a.updater = bc, t.stateNode = a, a._reactInternals = t, a = t.stateNode, a.props = r, a.state = t.memoizedState, a.refs = {}, ho(t), o = n.contextType, a.context = typeof o == "object" && o ? Ta(o) : ji, a.state = t.memoizedState, o = n.getDerivedStateFromProps, typeof o == "function" && (yc(t, n, o, r), a.state = t.memoizedState), typeof n.getDerivedStateFromProps == "function" || typeof a.getSnapshotBeforeUpdate == "function" || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (o = a.state, typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount(), o !== a.state && bc.enqueueReplaceState(a, a.state, null), Co(t, r, a, i), So(), a.state = t.memoizedState), typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !0;
		} else if (e === null) {
			a = t.stateNode;
			var s = t.memoizedProps, c = Cc(n, s);
			a.props = c;
			var l = a.context, u = n.contextType;
			o = ji, typeof u == "object" && u && (o = Ta(u));
			var d = n.getDerivedStateFromProps;
			u = typeof d == "function" || typeof a.getSnapshotBeforeUpdate == "function", s = t.pendingProps !== s, u || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (s || l !== o) && Sc(t, a, r, o), mo = !1;
			var f = t.memoizedState;
			a.state = f, Co(t, r, a, i), So(), l = t.memoizedState, s || f !== l || mo ? (typeof d == "function" && (yc(t, n, d, r), l = t.memoizedState), (c = mo || xc(t, n, c, r, f, l, o)) ? (u || typeof a.UNSAFE_componentWillMount != "function" && typeof a.componentWillMount != "function" || (typeof a.componentWillMount == "function" && a.componentWillMount(), typeof a.UNSAFE_componentWillMount == "function" && a.UNSAFE_componentWillMount()), typeof a.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = r, t.memoizedState = l), a.props = r, a.state = l, a.context = o, r = c) : (typeof a.componentDidMount == "function" && (t.flags |= 4194308), r = !1);
		} else {
			a = t.stateNode, go(e, t), o = t.memoizedProps, u = Cc(n, o), a.props = u, d = t.pendingProps, f = a.context, l = n.contextType, c = ji, typeof l == "object" && l && (c = Ta(l)), s = n.getDerivedStateFromProps, (l = typeof s == "function" || typeof a.getSnapshotBeforeUpdate == "function") || typeof a.UNSAFE_componentWillReceiveProps != "function" && typeof a.componentWillReceiveProps != "function" || (o !== d || f !== c) && Sc(t, a, r, c), mo = !1, f = t.memoizedState, a.state = f, Co(t, r, a, i), So();
			var p = t.memoizedState;
			o !== d || f !== p || mo || e !== null && e.dependencies !== null && Ca(e.dependencies) ? (typeof s == "function" && (yc(t, n, s, r), p = t.memoizedState), (u = mo || xc(t, n, u, r, f, p, c) || e !== null && e.dependencies !== null && Ca(e.dependencies)) ? (l || typeof a.UNSAFE_componentWillUpdate != "function" && typeof a.componentWillUpdate != "function" || (typeof a.componentWillUpdate == "function" && a.componentWillUpdate(r, p, c), typeof a.UNSAFE_componentWillUpdate == "function" && a.UNSAFE_componentWillUpdate(r, p, c)), typeof a.componentDidUpdate == "function" && (t.flags |= 4), typeof a.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), t.memoizedProps = r, t.memoizedState = p), a.props = r, a.state = p, a.context = c, r = u) : (typeof a.componentDidUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 4), typeof a.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && f === e.memoizedState || (t.flags |= 1024), r = !1);
		}
		return a = r, Gc(e, t), r = !!(t.flags & 128), a || r ? (a = t.stateNode, n = r && typeof n.getDerivedStateFromError != "function" ? null : a.render(), t.flags |= 1, e !== null && r ? (t.child = fo(t, e.child, null, i), t.child = fo(t, null, n, i)) : Fc(e, t, n, i), t.memoizedState = a.state, e = t.child) : e = ul(e, t, i), e;
	}
	function Yc(e, t, n, r) {
		return fa(), t.flags |= 256, Fc(e, t, n, r), t.child;
	}
	var Xc = {
		dehydrated: null,
		treeContext: null,
		retryLane: 0,
		hydrationErrors: null
	};
	function Zc(e) {
		return {
			baseLanes: e,
			cachePool: Ja()
		};
	}
	function Qc(e, t, n) {
		return e = e === null ? 0 : e.childLanes & ~n, t && (e |= ld), e;
	}
	function $c(e, t, n) {
		var r = t.pendingProps, i = !1, a = !!(t.flags & 128), o;
		if ((o = a) || (o = e !== null && e.memoizedState === null ? !1 : !!(Ro.current & 2)), o && (i = !0, t.flags &= -129), o = !!(t.flags & 32), t.flags &= -33, e === null) {
			if (B) {
				if (i ? No(t) : Io(), (e = z) ? (e = am(e, oa), e = e !== null && e.data !== "&" ? e : null, e !== null && (t.memoizedState = {
					dehydrated: e,
					treeContext: Xi === null ? null : {
						id: Zi,
						overflow: Qi
					},
					retryLane: 536870912,
					hydrationErrors: null
				}, n = Bi(e), n.return = t, t.child = n, ia = t, z = null)) : e = null, e === null) throw ca(t);
				return t.lanes = sm(e) ? 32 : 536870912, null;
			}
			return a = r.children, r = r.fallback, i ? (Io(), i = t.mode, a = tl({
				mode: "hidden",
				children: a
			}, i), r = Ri(r, i, n, null), a.return = t, r.return = t, a.sibling = r, t.child = a, r = t.child, r.memoizedState = Zc(n), r.childLanes = Qc(e, o, n), t.memoizedState = Xc, Bc(null, r)) : (No(t), el(t, a));
		}
		var s = e.memoizedState;
		if (s !== null) {
			var c = s.dehydrated;
			if (c !== null) return rl(e, t, a, o, r, c, s, n);
		}
		return i ? (Io(), i = r.fallback, a = t.mode, s = e.child, c = s.sibling, r = Fi(s, {
			mode: "hidden",
			children: r.children
		}), r.subtreeFlags = s.subtreeFlags & 0x47f00000, c === null ? (i = Ri(i, a, n, null), i.flags |= 2) : i = Fi(c, i), i.return = t, r.return = t, r.sibling = i, t.child = r, Bc(null, r), r = t.child, i = e.child.memoizedState, i === null ? i = Zc(n) : (a = i.cachePool, a === null ? a = Ja() : (s = ja._currentValue, a = a.parent === s ? a : {
			parent: s,
			pool: s
		}), i = {
			baseLanes: i.baseLanes | n,
			cachePool: a
		}), r.memoizedState = i, r.childLanes = Qc(e, o, n), t.memoizedState = Xc, Bc(e.child, r)) : (No(t), n = e.child, e = n.sibling, n = Fi(n, {
			mode: "visible",
			children: r.children
		}), n.return = t, n.sibling = null, e !== null && (o = t.deletions, o === null ? (t.deletions = [e], t.flags |= 16) : o.push(e)), t.child = n, t.memoizedState = null, n);
	}
	function el(e, t) {
		return t = tl({
			mode: "visible",
			children: t
		}, e.mode), t.return = e, e.child = t;
	}
	function tl(e, t) {
		return e = Ni(22, e, null, t), e.lanes = 0, e;
	}
	function nl(e, t, n) {
		return fo(t, e.child, null, n), e = el(t, t.pendingProps.children), e.flags |= 2, t.memoizedState = null, e;
	}
	function rl(e, t, n, r, i, a, o, c) {
		if (n) return t.flags & 256 ? (No(t), t.flags &= -257, nl(e, t, c)) : t.memoizedState === null ? (Io(), a = i.fallback, o = t.mode, i = tl({
			mode: "visible",
			children: i.children
		}, o), a = Ri(a, o, c, null), a.flags |= 2, i.return = t, a.return = t, i.sibling = a, t.child = i, fo(t, e.child, null, c), i = t.child, i.memoizedState = Zc(c), i.childLanes = Qc(e, r, c), t.memoizedState = Xc, Bc(null, i)) : (Io(), t.child = e.child, t.flags |= 128, null);
		if (No(t), sm(a)) {
			if (r = a.nextSibling && a.nextSibling.dataset) var l = r.dgst;
			return r = l, r !== "" && (i = Error(s(419)), i.stack = "", i.digest = r, ma({
				value: i,
				source: null,
				stack: null
			})), nl(e, t, c);
		}
		if (Pc || Sa(e, t, c, !1), r = (c & e.childLanes) !== 0, Pc || r) {
			if (Eo.current !== null) return nl(e, t, c);
			if (r = q, r !== null && (i = _t(r, c), i !== 0 && i !== o.retryLane)) throw o.retryLane = i, Oi(e, i), Pd(r, e, i), Nc;
			return om(a) || Kd(), nl(e, t, c);
		}
		return om(a) ? (t.flags |= 192, t.child = e.child, null) : (e = o.treeContext, z = lm(a.nextSibling), ia = t, B = !0, aa = null, oa = !1, e !== null && ra(t, e), t = el(t, i.children), t.flags |= 0x8001000, t);
	}
	function il(e, t, n) {
		e.lanes |= t;
		var r = e.alternate;
		r !== null && (r.lanes |= t), ba(e.return, t, n);
	}
	function al(e) {
		for (var t = null; e !== null;) {
			var n = e.alternate;
			n !== null && Vo(n) === null && (t = e), e = e.sibling;
		}
		return t;
	}
	function ol(e, t, n, r, i, a) {
		var o = e.memoizedState;
		o === null ? e.memoizedState = {
			isBackwards: t,
			rendering: null,
			renderingStartTime: 0,
			last: r,
			tail: n,
			tailMode: i,
			treeForkCount: a
		} : (o.isBackwards = t, o.rendering = null, o.renderingStartTime = 0, o.last = r, o.tail = n, o.tailMode = i, o.treeForkCount = a);
	}
	function sl(e) {
		var t = e.child;
		for (e.child = null; t !== null;) {
			var n = t.sibling;
			t.sibling = e.child, e.child = t, t = n;
		}
	}
	function cl(e, t, n) {
		var r = t.pendingProps, i = r.revealOrder, a = r.tail;
		r = r.children;
		var o = Ro.current;
		if (t.flags & 128) return zo(t, o), null;
		var s = !!(o & 2);
		if (s ? (o = o & 1 | 2, t.flags |= 128) : o &= 1, zo(t, o), i === "backwards" && e !== null ? (sl(e), Fc(e, t, r, n), sl(e)) : Fc(e, t, r, n), r = B ? qi : 0, !s && e !== null && e.flags & 128) e: for (e = t.child; e !== null;) {
			if (e.tag === 13) e.memoizedState !== null && il(e, n, t);
			else if (e.tag === 19) il(e, n, t);
			else if (e.child !== null) {
				e.child.return = e, e = e.child;
				continue;
			}
			if (e === t) break;
			for (; e.sibling === null;) {
				if (e.return === null || e.return === t) break e;
				e = e.return;
			}
			e.sibling.return = e.return, e = e.sibling;
		}
		switch (i) {
			case "backwards":
				n = al(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null, sl(t)), ol(t, !0, i, null, a, r);
				break;
			case "unstable_legacy-backwards":
				for (n = null, i = t.child, t.child = null; i !== null;) {
					if (e = i.alternate, e !== null && Vo(e) === null) {
						t.child = i;
						break;
					}
					e = i.sibling, i.sibling = n, n = i, i = e;
				}
				ol(t, !0, n, null, a, r);
				break;
			case "together":
				ol(t, !1, null, null, void 0, r);
				break;
			case "independent":
				t.memoizedState = null;
				break;
			default: n = al(t.child), n === null ? (i = t.child, t.child = null) : (i = n.sibling, n.sibling = null), ol(t, !1, i, n, a, r);
		}
		return t.child;
	}
	function ll(e, t, n) {
		var r = t.pendingProps;
		return va(t, t.type, r.value), Fc(e, t, r.children, n), t.child;
	}
	function ul(e, t, n) {
		if (e !== null && (t.dependencies = e.dependencies), od |= t.lanes, (n & t.childLanes) === 0) {
			if (e !== null) {
				if (Sa(e, t, n, !1), (n & t.childLanes) === 0) return null;
			} else return null;
		}
		if (e !== null && t.child !== e.child) throw Error(s(153));
		if (t.child !== null) {
			for (e = t.child, n = Fi(e, e.pendingProps), t.child = n, n.return = t; e.sibling !== null;) e = e.sibling, n = n.sibling = Fi(e, e.pendingProps), n.return = t;
			n.sibling = null;
		}
		return t.child;
	}
	function dl(e, t) {
		return (e.lanes & t) !== 0 || (e = e.dependencies, !!(e !== null && Ca(e)));
	}
	function fl(e, t, n) {
		switch (t.tag) {
			case 3:
				De(t, t.stateNode.containerInfo), va(t, ja, e.memoizedState.cache), fa();
				break;
			case 27:
			case 5:
				ke(t);
				break;
			case 4:
				De(t, t.stateNode.containerInfo);
				break;
			case 10:
				va(t, t.type, t.memoizedProps.value);
				break;
			case 31:
				if (t.memoizedState !== null) return t.flags |= 128, Po(t), null;
				break;
			case 13:
				var r = t.memoizedState;
				if (r !== null) {
					if (r.dehydrated !== null) return No(t), t.flags |= 128, null;
					r = Sa(e, t, n, !1);
					var i = t.child.childLanes;
					return r || (n & i) !== 0 ? $c(e, t, n) : (No(t), e = ul(e, t, n), e === null ? null : e.sibling);
				}
				No(t);
				break;
			case 19:
				if (t.flags & 128) return cl(e, t, n);
				if (i = !!(e.flags & 128), r = (n & t.childLanes) !== 0, r ||= (Sa(e, t, n, !1), (n & t.childLanes) !== 0), i) {
					if (r) return cl(e, t, n);
					t.flags |= 128;
				}
				if (i = t.memoizedState, i !== null && (i.rendering = null, i.tail = null, i.lastEffect = null), zo(t, Ro.current), r) break;
				return null;
			case 22: return t.lanes = 0, zc(e, t, n, t.pendingProps);
			case 24: va(t, ja, e.memoizedState.cache);
		}
		return ul(e, t, n);
	}
	function pl(e, t, n) {
		if (e !== null) {
			if (e.memoizedProps !== t.pendingProps) Pc = !0;
			else {
				if (!dl(e, n) && !(t.flags & 128)) return Pc = !1, fl(e, t, n);
				Pc = !!(e.flags & 131072);
			}
		} else Pc = !1, B && t.flags & 1048576 && ea(t, qi, t.index);
		switch (t.lanes = 0, t.tag) {
			case 16:
				e: {
					var r = t.pendingProps;
					if (e = to(t.elementType), t.type = e, typeof e == "function") Pi(e) ? (r = Cc(e, r), t.tag = 1, t = Jc(null, t, e, r, n)) : (t.tag = 0, t = Kc(null, t, e, r, n));
					else {
						if (e != null) {
							var i = e.$$typeof;
							if (i === ae) {
								t.tag = 11, t = Ic(null, t, e, r, n);
								break e;
							}
							if (i === se) {
								t.tag = 14, t = Lc(null, t, e, r, n);
								break e;
							}
							if (i === ie) {
								t.tag = 10, t.type = e, t = ll(null, t, n);
								break e;
							}
						}
						throw t = ge(e) || e, Error(s(306, t, ""));
					}
				}
				return t;
			case 0: return Kc(e, t, t.type, t.pendingProps, n);
			case 1: return r = t.type, i = Cc(r, t.pendingProps), Jc(e, t, r, i, n);
			case 3:
				e: {
					if (De(t, t.stateNode.containerInfo), e === null) throw Error(s(387));
					r = t.pendingProps;
					var a = t.memoizedState;
					i = a.element, go(e, t), Co(t, r, null, n);
					var o = t.memoizedState;
					if (r = o.cache, va(t, ja, r), r !== a.cache && xa(t, [ja], n, !0), So(), r = o.element, a.isDehydrated) {
						if (a = {
							element: r,
							isDehydrated: !1,
							cache: o.cache
						}, t.updateQueue.baseState = a, t.memoizedState = a, t.flags & 256) {
							t = Yc(e, t, r, n);
							break e;
						}
						if (r !== i) {
							i = Ui(Error(s(424)), t), ma(i), t = Yc(e, t, r, n);
							break e;
						}
						for (e = t.stateNode.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, z = lm(e.firstChild), ia = t, B = !0, aa = null, oa = !0, n = po(t, null, r, n), t.child = n; n;) n.flags = n.flags & -3 | 0x8001000, n = n.sibling;
					} else {
						if (fa(), r === i) {
							t = ul(e, t, n);
							break e;
						}
						Fc(e, t, r, n);
					}
					t = t.child;
				}
				return t;
			case 26: return Gc(e, t), e === null ? (n = Nm(t.type, null, t.pendingProps, null)) ? t.memoizedState = n : B || (t.stateNode = fp(t.type, t.pendingProps, Te.current, t)) : t.memoizedState = Nm(t.type, e.memoizedProps, t.pendingProps, e.memoizedState), null;
			case 27: return ke(t), e === null && B && (r = t.stateNode = hm(t.type, t.pendingProps, Te.current), ia = t, oa = !0, i = z, Sp(t.type) ? (um = i, z = lm(r.firstChild)) : z = i), Fc(e, t, t.pendingProps.children, n), Gc(e, t), e === null && (t.flags |= 4194304), t.child;
			case 5: return e === null && B && ((i = r = z) && (r = rm(r, t.type, t.pendingProps, oa), r === null ? i = !1 : (t.stateNode = r, ia = t, z = lm(r.firstChild), oa = !1, i = !0)), i || ca(t)), ke(t), i = t.type, a = t.pendingProps, o = e === null ? null : e.memoizedProps, r = a.children, pp(i, a) ? r = null : o !== null && pp(i, o) && (t.flags |= 32), t.memoizedState !== null && (i = $o(e, t, ns, null, null, n), sh._currentValue = i), Gc(e, t), Fc(e, t, r, n), t.child;
			case 6: return e === null && B && ((e = n = z) && (n = im(n, t.pendingProps, oa), n === null ? e = !1 : (t.stateNode = n, ia = t, z = null, e = !0)), e || ca(t)), null;
			case 13: return $c(e, t, n);
			case 4: return De(t, t.stateNode.containerInfo), r = t.pendingProps, e === null ? t.child = fo(t, null, r, n) : Fc(e, t, r, n), t.child;
			case 11: return Ic(e, t, t.type, t.pendingProps, n);
			case 7: return r = t.pendingProps, Gc(e, t), Fc(e, t, r, n), t.child;
			case 8:
			case 12: return Fc(e, t, t.pendingProps.children, n), t.child;
			case 10: return ll(e, t, n);
			case 9: return i = t.type._context, r = t.pendingProps.children, wa(t), i = Ta(i), r = r(i), t.flags |= 1, Fc(e, t, r, n), t.child;
			case 14: return Lc(e, t, t.type, t.pendingProps, n);
			case 15: return Rc(e, t, t.type, t.pendingProps, n);
			case 19: return cl(e, t, n);
			case 31: return Wc(e, t, n);
			case 22: return zc(e, t, n, t.pendingProps);
			case 24: return wa(t), r = Ta(ja), e === null ? (i = Ka(), i === null && (i = q, a = Ma(), i.pooledCache = a, a.refCount++, a !== null && (i.pooledCacheLanes |= n), i = a), t.memoizedState = {
				parent: r,
				cache: i
			}, ho(t), va(t, ja, i)) : ((e.lanes & n) !== 0 && (go(e, t), Co(t, null, null, n), So()), i = e.memoizedState, a = t.memoizedState, i.parent === r ? (r = a.cache, va(t, ja, r), r !== i.cache && xa(t, [ja], n, !0)) : (i = {
				parent: r,
				cache: r
			}, t.memoizedState = i, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = i), va(t, ja, r))), Fc(e, t, t.pendingProps.children, n), t.child;
			case 30: return t.stateNode === null && (t.stateNode = {
				autoName: null,
				paired: null,
				clones: null,
				ref: null
			}), r = t.pendingProps, r.name != null && r.name !== "auto" ? t.flags |= e === null ? 18882560 : 18874368 : B && ta(t), e !== null && e.memoizedProps.name !== r.name ? t.flags |= 4194816 : Gc(e, t), Fc(e, t, r.children, n), t.child;
			case 29: throw t.pendingProps;
		}
		throw Error(s(156, t.tag));
	}
	function ml(e) {
		e.flags |= 4;
	}
	function hl(e, t, n, r, i) {
		var a;
		if ((a = !!(e.mode & 32)) && (a = n === null ? Jm(t, r) : Jm(t, r) && (r.src !== n.src || r.srcSet !== n.srcSet)), a) {
			if (e.flags |= 16777216, (i & 335544128) === i) {
				if (e.stateNode.complete) e.flags |= 8192;
				else if (Ud()) e.flags |= 8192;
				else throw no = Qa, Xa;
			}
		} else e.flags &= -16777217;
	}
	function gl(e, t) {
		if (t.type !== "stylesheet" || t.state.loading & 4) e.flags &= -16777217;
		else if (e.flags |= 16777216, !Ym(t)) {
			if (Ud()) e.flags |= 8192;
			else throw no = Qa, Xa;
		}
	}
	function _l(e, t) {
		t !== null && (e.flags |= 4), e.flags & 16384 && (t = e.tag === 22 ? 536870912 : dt(), e.lanes |= t, ud |= t);
	}
	function vl(e, t) {
		if (!B) switch (e.tailMode) {
			case "visible": break;
			case "collapsed":
				for (var n = e.tail, r = null; n !== null;) n.alternate !== null && (r = n), n = n.sibling;
				r === null ? t || e.tail === null ? e.tail = null : e.tail.sibling = null : r.sibling = null;
				break;
			default:
				for (t = e.tail, n = null; t !== null;) t.alternate !== null && (n = t), t = t.sibling;
				n === null ? e.tail = null : n.sibling = null;
		}
	}
	function U(e) {
		var t = e.alternate !== null && e.alternate.child === e.child, n = 0, r = 0;
		if (t) for (var i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags & 0x47f00000, r |= i.flags & 0x47f00000, i.return = e, i = i.sibling;
		else for (i = e.child; i !== null;) n |= i.lanes | i.childLanes, r |= i.subtreeFlags, r |= i.flags, i.return = e, i = i.sibling;
		return e.subtreeFlags |= r, e.childLanes = n, t;
	}
	function yl(e, t, n) {
		var r = t.pendingProps;
		switch (na(t), t.tag) {
			case 16:
			case 15:
			case 0:
			case 11:
			case 7:
			case 8:
			case 12:
			case 9:
			case 14:
			case 1: return U(t), null;
			case 3: return n = t.stateNode, r = null, e !== null && (r = e.memoizedState.cache), t.memoizedState.cache !== r && (t.flags |= 2048), ya(ja), Oe(), n.pendingContext && (n.context = n.pendingContext, n.pendingContext = null), (e === null || e.child === null) && (da(t) ? ml(t) : e === null || e.memoizedState.isDehydrated && !(t.flags & 256) || (t.flags |= 1024, pa())), U(t), null;
			case 26:
				var i = t.type, a = t.memoizedState;
				return e === null ? (ml(t), a === null ? (U(t), hl(t, i, null, r, n)) : (U(t), gl(t, a))) : a ? a === e.memoizedState ? (U(t), t.flags &= -16777217) : (ml(t), U(t), gl(t, a)) : (e = e.memoizedProps, e !== r && ml(t), U(t), hl(t, i, e, r, n)), null;
			case 27:
				if (Ae(t), n = Te.current, i = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && ml(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(s(166));
						return U(t), t.subtreeFlags &= -33554433, null;
					}
					e = Ce.current, da(t) ? la(t, e) : (e = hm(i, r, n), t.stateNode = e, ml(t));
				}
				return U(t), t.subtreeFlags &= -33554433, null;
			case 5:
				if (Ae(t), i = t.type, e !== null && t.stateNode != null) e.memoizedProps !== r && ml(t);
				else {
					if (!r) {
						if (t.stateNode === null) throw Error(s(166));
						return U(t), t.subtreeFlags &= -33554433, null;
					}
					if (a = Ce.current, da(t)) la(t, a);
					else {
						var o = lp(Te.current);
						switch (a) {
							case 1:
								a = o.createElementNS("http://www.w3.org/2000/svg", i);
								break;
							case 2:
								a = o.createElementNS("http://www.w3.org/1998/Math/MathML", i);
								break;
							default: switch (i) {
								case "svg":
									a = o.createElementNS("http://www.w3.org/2000/svg", i);
									break;
								case "math":
									a = o.createElementNS("http://www.w3.org/1998/Math/MathML", i);
									break;
								case "script":
									a = o.createElement("div"), a.innerHTML = "<script><\/script>", a = a.removeChild(a.firstChild);
									break;
								case "select":
									a = typeof r.is == "string" ? o.createElement("select", { is: r.is }) : o.createElement("select"), r.multiple ? a.multiple = !0 : r.size && (a.size = r.size);
									break;
								default: a = typeof r.is == "string" ? o.createElement(i, { is: r.is }) : o.createElement(i);
							}
						}
						a[Ct] = t, a[wt] = r;
						e: for (o = t.child; o !== null;) {
							if (o.tag === 5 || o.tag === 6) a.appendChild(o.stateNode);
							else if (o.tag !== 4 && o.tag !== 27 && o.child !== null) {
								o.child.return = o, o = o.child;
								continue;
							}
							if (o === t) break;
							for (; o.sibling === null;) {
								if (o.return === null || o.return === t) break e;
								o = o.return;
							}
							o.sibling.return = o.return, o = o.sibling;
						}
						switch (t.stateNode = a, np(a, i, r), i) {
							case "button":
							case "input":
							case "select":
							case "textarea":
								r = !!r.autoFocus;
								break;
							case "img":
								r = !0;
								break;
							default: r = !1;
						}
						r && ml(t);
					}
				}
				return U(t), t.subtreeFlags &= -33554433, hl(t, t.type, e === null ? null : e.memoizedProps, t.pendingProps, n), null;
			case 6:
				if (e && t.stateNode != null) e.memoizedProps !== r && ml(t);
				else {
					if (typeof r != "string" && t.stateNode === null) throw Error(s(166));
					if (e = Te.current, da(t)) {
						if (e = t.stateNode, n = t.memoizedProps, r = null, i = ia, i !== null) switch (i.tag) {
							case 27:
							case 5: r = i.memoizedProps;
						}
						e[Ct] = t, e = !!(e.nodeValue === n || r !== null && !0 === r.suppressHydrationWarning || ep(e.nodeValue, n)), e || ca(t, !0);
					} else e = lp(e).createTextNode(r), e[Ct] = t, t.stateNode = e;
				}
				return U(t), null;
			case 31:
				if (n = t.memoizedState, e === null || e.memoizedState !== null) {
					if (r = da(t), n !== null) {
						if (e === null) {
							if (!r) throw Error(s(318));
							if (e = t.memoizedState, e = e === null ? null : e.dehydrated, !e) throw Error(s(557));
							e[Ct] = t;
						} else fa(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						U(t), e = !1;
					} else n = pa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = n), e = !0;
					if (!e) return t.flags & 256 ? (Lo(t), t) : (Lo(t), null);
					if (t.flags & 128) throw Error(s(558));
				}
				return U(t), null;
			case 13:
				if (r = t.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
					if (i = da(t), r !== null && r.dehydrated !== null) {
						if (e === null) {
							if (!i) throw Error(s(318));
							if (i = t.memoizedState, i = i === null ? null : i.dehydrated, !i) throw Error(s(317));
							i[Ct] = t;
						} else fa(), !(t.flags & 128) && (t.memoizedState = null), t.flags |= 4;
						U(t), i = !1;
					} else i = pa(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = i), i = !0;
					if (!i) return t.flags & 256 ? (Lo(t), t) : (Lo(t), null);
				}
				return Lo(t), t.flags & 128 ? (t.lanes = n, t) : (n = r !== null, e = e !== null && e.memoizedState !== null, n && (r = t.child, i = null, r.alternate !== null && r.alternate.memoizedState !== null && r.alternate.memoizedState.cachePool !== null && (i = r.alternate.memoizedState.cachePool.pool), a = null, r.memoizedState !== null && r.memoizedState.cachePool !== null && (a = r.memoizedState.cachePool.pool), a !== i && (r.flags |= 2048)), n !== e && n && (t.child.flags |= 8192), _l(t, t.updateQueue), U(t), null);
			case 4: return Oe(), e === null && Wf(t.stateNode.containerInfo), t.flags |= 67108864, U(t), null;
			case 10: return ya(t.type), U(t), null;
			case 19:
				if (Bo(t), r = t.memoizedState, r === null) return U(t), null;
				if (i = !!(t.flags & 128), a = r.rendering, a === null) {
					if (i) vl(r, !1);
					else {
						if (ad !== 0 || e !== null && e.flags & 128) for (e = t.child; e !== null;) {
							if (a = Vo(e), a !== null) {
								for (t.flags |= 128, vl(r, !1), e = a.updateQueue, t.updateQueue = e, _l(t, e), t.subtreeFlags = 0, e = n, n = t.child; n !== null;) Ii(n, e), n = n.sibling;
								return zo(t, Ro.current & 1 | 2), B && $i(t, r.treeForkCount), t.child;
							}
							e = e.sibling;
						}
						r.tail !== null && Ue() > gd && (t.flags |= 128, i = !0, vl(r, !1), t.lanes = 4194304);
					}
				} else {
					if (!i) {
						if (e = Vo(a), e !== null) {
							if (t.flags |= 128, i = !0, e = e.updateQueue, t.updateQueue = e, _l(t, e), vl(r, !0), r.tail === null && r.tailMode !== "collapsed" && r.tailMode !== "visible" && !a.alternate && !B) return U(t), null;
						} else 2 * Ue() - r.renderingStartTime > gd && n !== 536870912 && (t.flags |= 128, i = !0, vl(r, !1), t.lanes = 4194304);
					}
					r.isBackwards ? (a.sibling = t.child, t.child = a) : (e = r.last, e === null ? t.child = a : e.sibling = a, r.last = a);
				}
				if (r.tail !== null) {
					e = r.tail;
					e: {
						for (n = e; n !== null;) {
							if (n.alternate !== null) {
								n = !1;
								break e;
							}
							n = n.sibling;
						}
						n = !0;
					}
					return r.rendering = e, r.tail = e.sibling, r.renderingStartTime = Ue(), e.sibling = null, a = Ro.current, a = i ? a & 1 | 2 : a & 1, r.tailMode === "visible" || r.tailMode === "collapsed" || !n || B ? zo(t, a) : (n = a, F(jo, t), F(Ro, n), Mo === null && (Mo = t)), B && $i(t, r.treeForkCount), e;
				}
				return U(t), null;
			case 22:
			case 23: return Lo(t), Ao(), r = t.memoizedState !== null, e === null ? r && (t.flags |= 8192) : e.memoizedState !== null !== r && (t.flags |= 8192), r ? n & 536870912 && !(t.flags & 128) && (U(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : U(t), n = t.updateQueue, n !== null && _l(t, n.retryQueue), n = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), r = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (r = t.memoizedState.cachePool.pool), r !== n && (t.flags |= 2048), e !== null && Se(Ga), null;
			case 24: return n = null, e !== null && (n = e.memoizedState.cache), t.memoizedState.cache !== n && (t.flags |= 2048), ya(ja), U(t), null;
			case 25: return null;
			case 30: return t.flags |= 33554432, U(t), null;
		}
		throw Error(s(156, t.tag));
	}
	function bl(e, t) {
		switch (na(t), t.tag) {
			case 1: return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 3: return ya(ja), Oe(), e = t.flags, e & 65536 && !(e & 128) ? (t.flags = e & -65537 | 128, t) : null;
			case 26:
			case 27:
			case 5: return Ae(t), null;
			case 31:
				if (t.memoizedState !== null) {
					if (Lo(t), t.alternate === null) throw Error(s(340));
					fa();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 13:
				if (Lo(t), e = t.memoizedState, e !== null && e.dehydrated !== null) {
					if (t.alternate === null) throw Error(s(340));
					fa();
				}
				return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 19: return Bo(t), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null), t.flags |= 4, t) : null;
			case 4: return Oe(), null;
			case 10: return ya(t.type), null;
			case 22:
			case 23: return Lo(t), Ao(), e !== null && Se(Ga), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
			case 24: return ya(ja), null;
			default: return null;
		}
	}
	function xl(e, t) {
		switch (na(t), t.tag) {
			case 3:
				ya(ja), Oe();
				break;
			case 26:
			case 27:
			case 5:
				Ae(t);
				break;
			case 4:
				Oe();
				break;
			case 31:
				t.memoizedState !== null && Lo(t);
				break;
			case 13:
				Lo(t);
				break;
			case 19:
				Bo(t);
				break;
			case 10:
				ya(t.type);
				break;
			case 22:
			case 23:
				Lo(t), Ao(), e !== null && Se(Ga);
				break;
			case 24: ya(ja);
		}
	}
	function Sl(e, t) {
		try {
			var n = t.updateQueue, r = n === null ? null : n.lastEffect;
			if (r !== null) {
				var i = r.next;
				n = i;
				do {
					if ((n.tag & e) === e) {
						r = void 0;
						var a = n.create, o = n.inst;
						r = a(), o.destroy = r;
					}
					n = n.next;
				} while (n !== i);
			}
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function Cl(e, t, n) {
		try {
			var r = t.updateQueue, i = r === null ? null : r.lastEffect;
			if (i !== null) {
				var a = i.next;
				r = a;
				do {
					if ((r.tag & e) === e) {
						var o = r.inst, s = o.destroy;
						if (s !== void 0) {
							o.destroy = void 0, i = t;
							var c = n, l = s;
							try {
								l();
							} catch (e) {
								Z(i, c, e);
							}
						}
					}
					r = r.next;
				} while (r !== a);
			}
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function wl(e) {
		var t = e.updateQueue;
		if (t !== null) {
			var n = e.stateNode;
			try {
				To(t, n);
			} catch (t) {
				Z(e, e.return, t);
			}
		}
	}
	function Tl(e, t, n) {
		n.props = Cc(e.type, e.memoizedProps), n.state = e.memoizedState;
		try {
			n.componentWillUnmount();
		} catch (n) {
			Z(e, t, n);
		}
	}
	function El(e, t) {
		try {
			var n = e.ref;
			if (n !== null) {
				switch (e.tag) {
					case 26:
					case 27:
					case 5:
						var r = e.stateNode;
						break;
					case 30:
						var i = e.stateNode, a = vi(e.memoizedProps, i);
						(i.ref === null || i.ref.name !== a) && (i.ref = Pp(a)), r = i.ref;
						break;
					case 7:
						if (e.stateNode === null) {
							var o = new Fp(e);
							h(e.child, !1, Qp, o, void 0, void 0), e.stateNode = o;
						}
						r = e.stateNode;
						break;
					default: r = e.stateNode;
				}
				typeof n == "function" ? e.refCleanup = n(r) : n.current = r;
			}
		} catch (n) {
			Z(e, t, n);
		}
	}
	function Dl(e, t) {
		var n = e.ref, r = e.refCleanup;
		if (n !== null) {
			if (typeof r == "function") try {
				r();
			} catch (n) {
				Z(e, t, n);
			} finally {
				e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
			}
			else if (typeof n == "function") try {
				n(null);
			} catch (n) {
				Z(e, t, n);
			}
			else n.current = null;
		}
	}
	function Ol(e, t) {
		if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && e.alternate === null && t !== null) for (var n = 0; n < t.length; n++) em(e.stateNode, t[n]);
	}
	function kl(e) {
		for (var t = e.return; t !== null && (Ml(t) && em(e.stateNode, t.stateNode), !jl(t));) t = t.return;
	}
	function Al(e) {
		for (var t = e.return; t !== null && (Ml(t) && tm(e.stateNode, t.stateNode), !jl(t));) t = t.return;
	}
	function jl(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 27;
	}
	function Ml(e) {
		return e && e.tag === 7 && e.stateNode !== null;
	}
	function Nl(e) {
		var t = e.type, n = e.memoizedProps, r = e.stateNode;
		try {
			switch (t) {
				case "button":
				case "input":
				case "select":
				case "textarea":
					n.autoFocus && r.focus();
					break;
				case "img": n.src ? r.src = n.src : n.srcSet && (r.srcset = n.srcSet);
			}
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	function Pl(e, t, n) {
		try {
			var r = e.stateNode;
			ip(r, e.type, n, t), r[wt] = t;
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	function Fl(e) {
		return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && Sp(e.type) || e.tag === 4;
	}
	function Il(e) {
		e: for (;;) {
			for (; e.sibling === null;) {
				if (e.return === null || Fl(e.return)) return null;
				e = e.return;
			}
			for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18;) {
				if (e.tag === 27 && Sp(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
				e.child.return = e, e = e.child;
			}
			if (!(e.flags & 2)) return e.stateNode;
		}
	}
	function Ll(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? (n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n).insertBefore(i, t) : (t = n.nodeType === 9 ? n.body : n.nodeName === "HTML" ? n.ownerDocument.body : n, t.appendChild(i), n = n._reactRootContainer, n != null || t.onclick !== null || (t.onclick = yn)), Ol(e, r), R = !0;
		else if (i !== 4 && (i === 27 && (Ol(e, r), r = null, Sp(e.type) && (n = e.stateNode, t = null)), e = e.child, e !== null)) for (Ll(e, t, n, r), e = e.sibling; e !== null;) Ll(e, t, n, r), e = e.sibling;
	}
	function Rl(e, t, n, r) {
		var i = e.tag;
		if (i === 5 || i === 6) i = e.stateNode, t ? n.insertBefore(i, t) : n.appendChild(i), Ol(e, r), R = !0;
		else if (i !== 4 && (i === 27 && (Ol(e, r), r = null, Sp(e.type) && (n = e.stateNode)), e = e.child, e !== null)) for (Rl(e, t, n, r), e = e.sibling; e !== null;) Rl(e, t, n, r), e = e.sibling;
	}
	function zl(e) {
		var t = e.stateNode, n = e.memoizedProps;
		try {
			for (var r = e.type, i = t.attributes; i.length;) t.removeAttributeNode(i[0]);
			np(t, r, n), t[Ct] = e, t[wt] = n;
		} catch (t) {
			Z(e, e.return, t);
		}
	}
	var Bl = !1, Vl = null;
	function Hl(e) {
		(e.tag === 30 || e.subtreeFlags & 33554432) && (Bl = !0);
	}
	var Ul = null;
	function Wl() {
		var e = Ul;
		return Ul = null, e;
	}
	var Gl = 0;
	function Kl(e, t, n, r, i) {
		return Gl = 0, ql(e.child, t, n, r, i);
	}
	function ql(e, t, n, r, i) {
		for (var a = !1; e !== null;) {
			if (e.tag === 5) {
				var o = e.stateNode;
				if (r !== null) {
					var s = Op(o);
					r.push(s), s.view && (a = !0);
				} else a || Op(o).view && (a = !0);
				Bl = !0, Tp(o, Gl === 0 ? t : t + "_" + Gl, n), Gl++;
			} else e.tag === 22 && e.memoizedState !== null || e.tag === 30 && i || ql(e.child, t, n, r, i) && (a = !0);
			e = e.sibling;
		}
		return a;
	}
	function Jl(e, t) {
		for (; e !== null;) e.tag === 5 ? Ep(e.stateNode, e.memoizedProps) : e.tag === 22 && e.memoizedState !== null || e.tag === 30 && t || Jl(e.child, t), e = e.sibling;
	}
	function Yl(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if ((e.tag !== 22 || e.memoizedState === null) && (Yl(e), e.tag === 30 && e.flags & 18874368 && e.stateNode.paired)) {
				var t = e.memoizedProps;
				if (t.name == null || t.name === "auto") throw Error(s(544));
				var n = t.name;
				t = bi(t.default, t.share), t !== "none" && (Kl(e, n, t, null, !1) || Jl(e.child, !1));
			}
			e = e.sibling;
		}
	}
	function Xl(e, t) {
		if (e.tag === 30) {
			var n = e.stateNode, r = e.memoizedProps, i = vi(r, n), a = bi(r.default, n.paired ? r.share : r.enter);
			a === "none" ? Yl(e) : Kl(e, i, a, null, !1) ? (Yl(e), n.paired || t || Nd(e, r.onEnter)) : Jl(e.child, !1);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Xl(e, t), e = e.sibling;
		else Yl(e);
	}
	function Zl(e) {
		if (Vl !== null && Vl.size !== 0) {
			var t = Vl;
			if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
				if (e.tag !== 22 || e.memoizedState === null) {
					if (e.tag === 30 && e.flags & 18874368) {
						var n = e.memoizedProps, r = n.name;
						if (r != null && r !== "auto") {
							var i = t.get(r);
							if (i !== void 0) {
								var a = bi(n.default, n.share);
								if (a !== "none" && (Kl(e, r, a, null, !1) ? (a = e.stateNode, i.paired = a, a.paired = i, Nd(e, n.onShare)) : Jl(e.child, !1)), t.delete(r), t.size === 0) break;
							}
						}
					}
					Zl(e);
				}
				e = e.sibling;
			}
		}
	}
	function Ql(e) {
		if (e.tag === 30) {
			var t = e.memoizedProps, n = vi(t, e.stateNode), r = Vl === null ? void 0 : Vl.get(n), i = bi(t.default, r === void 0 ? t.exit : t.share);
			i !== "none" && (Kl(e, n, i, null, !1) ? r === void 0 ? Nd(e, t.onExit) : (i = e.stateNode, r.paired = i, i.paired = r, Vl.delete(n), Nd(e, t.onShare)) : Jl(e.child, !1)), Vl !== null && Zl(e);
		} else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) Ql(e), e = e.sibling;
		else Vl !== null && Zl(e);
	}
	function $l(e) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var t = e.memoizedProps, n = vi(t, e.stateNode);
				t = bi(t.default, t.update), e.flags &= -5, t !== "none" && Kl(e, n, t, e.memoizedState = [], !1);
			} else e.subtreeFlags & 33554432 && $l(e);
			e = e.sibling;
		}
	}
	function eu(e) {
		if (e.subtreeFlags & 18874368) for (e = e.child; e !== null;) {
			if (e.tag !== 22 || e.memoizedState === null) {
				if (e.tag === 30 && e.flags & 18874368) {
					var t = e.stateNode;
					t.paired !== null && (t.paired = null, Jl(e.child, !1));
				}
				eu(e);
			}
			e = e.sibling;
		}
	}
	function tu(e) {
		if (e.tag === 30) e.stateNode.paired = null, Jl(e.child, !1), eu(e);
		else if (e.subtreeFlags & 33554432) for (e = e.child; e !== null;) tu(e), e = e.sibling;
		else eu(e);
	}
	function nu(e) {
		for (e = e.child; e !== null;) e.tag === 30 ? Jl(e.child, !1) : e.subtreeFlags & 33554432 && nu(e), e = e.sibling;
	}
	function ru(e, t, n, r, i, a, o) {
		for (var s = !1; t !== null;) {
			if (t.tag === 5) {
				var c = t.stateNode;
				if (a !== null && Gl < a.length) {
					var l = a[Gl], u = Op(c);
					(l.view || u.view) && (s = !0);
					var d;
					if (d = !(e.flags & 4)) {
						if (u.clip) d = !0;
						else {
							d = l.rect;
							var f = u.rect;
							d = d.y !== f.y || d.x !== f.x || d.height !== f.height || d.width !== f.width;
						}
					}
					d && (e.flags |= 4), u.abs ? u = !l.abs : (l = l.rect, u = u.rect, u = l.height !== u.height || l.width !== u.width), u && (e.flags |= 32);
				} else e.flags |= 32;
				e.flags & 4 && Tp(c, Gl === 0 ? n : n + "_" + Gl, i), s && e.flags & 4 || (Ul === null && (Ul = []), Ul.push(c, Gl === 0 ? r : r + "_" + Gl, t.memoizedProps)), Gl++;
			} else (t.tag !== 22 || t.memoizedState === null) && (t.tag === 30 && o ? e.flags |= t.flags & 32 : ru(e, t.child, n, r, i, a, o) && (s = !0));
			t = t.sibling;
		}
		return s;
	}
	function iu(e, t) {
		for (e = e.child; e !== null;) {
			if (e.tag === 30) {
				var n = e.memoizedProps, r = e.stateNode, i = vi(n, r), a = bi(n.default, n.update);
				if (t) {
					r = r.clones;
					var o = r === null ? null : r.map(kp);
				} else o = e.memoizedState, e.memoizedState = null;
				r = e;
				var s = e.child;
				Gl = 0, i = ru(r, s, i, i, a, o, !1), e.flags & 4 && i && (t || Nd(e, n.onUpdate));
			} else e.subtreeFlags & 33554432 && iu(e, t);
			e = e.sibling;
		}
	}
	var au = !1, W = !1, ou = !1, su = !1, cu = typeof WeakSet == "function" ? WeakSet : Set, lu = null, uu = !1, du = !1, fu = !1, pu = !1;
	function mu(e, t, n) {
		if (e = e.containerInfo, sp = gh, e = Jr(e), Yr(e)) {
			if ("selectionStart" in e) var r = {
				start: e.selectionStart,
				end: e.selectionEnd
			};
			else e: {
				r = (r = e.ownerDocument) && r.defaultView || window;
				var i = r.getSelection && r.getSelection();
				if (i && i.rangeCount !== 0) {
					r = i.anchorNode;
					var a = i.anchorOffset, o = i.focusNode;
					i = i.focusOffset;
					try {
						r.nodeType, o.nodeType;
					} catch {
						r = null;
						break e;
					}
					var s = 0, c = -1, l = -1, u = 0, d = 0, f = e, p = null;
					t: for (;;) {
						for (var m; f !== r || a !== 0 && f.nodeType !== 3 || (c = s + a), f !== o || i !== 0 && f.nodeType !== 3 || (l = s + i), f.nodeType === 3 && (s += f.nodeValue.length), (m = f.firstChild) !== null;) p = f, f = m;
						for (;;) {
							if (f === e) break t;
							if (p === r && ++u === a && (c = s), p === o && ++d === i && (l = s), (m = f.nextSibling) !== null) break;
							f = p, p = f.parentNode;
						}
						f = m;
					}
					r = c === -1 || l === -1 ? null : {
						start: c,
						end: l
					};
				} else r = null;
			}
			r ||= {
				start: 0,
				end: 0
			};
		} else r = null;
		for (cp = {
			focusedElem: e,
			selectionRange: r
		}, gh = !1, n = (n & 335544064) === n, lu = t, t = n ? 9270 : 1024; lu !== null;) {
			if (e = lu, n && (r = e.deletions, r !== null)) for (a = 0; a < r.length; a++) n && Ql(r[a]);
			if (e.alternate === null && e.flags & 2) n && Hl(e), hu(n);
			else {
				if (e.tag === 22) {
					if (r = e.alternate, e.memoizedState !== null) {
						r !== null && r.memoizedState === null && n && Ql(r), hu(n);
						continue;
					}
					if (r !== null && r.memoizedState !== null) {
						n && Hl(e), hu(n);
						continue;
					}
				}
				r = e.child, (e.subtreeFlags & t) !== 0 && r !== null ? (r.return = e, lu = r) : (n && $l(e), hu(n));
			}
		}
		Vl = null;
	}
	function hu(e) {
		for (; lu !== null;) {
			var t = lu, n = e, r = t.alternate, i = t.flags;
			switch (t.tag) {
				case 0:
				case 11:
				case 15: break;
				case 1:
					if (i & 1024 && r !== null) {
						n = void 0, i = r.memoizedProps, r = r.memoizedState;
						var a = t.stateNode;
						try {
							var o = Cc(t.type, i);
							n = a.getSnapshotBeforeUpdate(o, r), a.__reactInternalSnapshotBeforeUpdate = n;
						} catch (e) {
							Z(t, t.return, e);
						}
					}
					break;
				case 3:
					if (i & 1024) {
						if (r = t.stateNode.containerInfo, n = r.nodeType, n === 9) nm(r);
						else if (n === 1) switch (r.nodeName) {
							case "HEAD":
							case "HTML":
							case "BODY":
								nm(r);
								break;
							default: r.textContent = "";
						}
					}
					break;
				case 5:
				case 26:
				case 27:
				case 6:
				case 4:
				case 17: break;
				case 30:
					n && r !== null && (n = vi(r.memoizedProps, r.stateNode), i = t.memoizedProps, i = bi(i.default, i.update), i !== "none" && Kl(r, n, i, r.memoizedState = [], !0));
					break;
				default: if (i & 1024) throw Error(s(163));
			}
			if (r = t.sibling, r !== null) {
				r.return = t.return, lu = r;
				break;
			}
			lu = t.return;
		}
	}
	function gu(e, t, n) {
		var r = n.flags;
		switch (n.tag) {
			case 0:
			case 11:
			case 15:
				Fu(e, n), r & 4 && Sl(5, n);
				break;
			case 1:
				if (Fu(e, n), r & 4) {
					if (e = n.stateNode, t === null) try {
						e.componentDidMount();
					} catch (e) {
						Z(n, n.return, e);
					}
					else {
						var i = Cc(n.type, t.memoizedProps);
						t = t.memoizedState;
						try {
							e.componentDidUpdate(i, t, e.__reactInternalSnapshotBeforeUpdate);
						} catch (e) {
							Z(n, n.return, e);
						}
					}
				}
				r & 64 && wl(n), r & 512 && El(n, n.return);
				break;
			case 3:
				if (Fu(e, n), r & 64 && (e = n.updateQueue, e !== null)) {
					if (t = null, n.child !== null) switch (n.child.tag) {
						case 27:
						case 5:
						case 1: t = n.child.stateNode;
					}
					try {
						To(e, t);
					} catch (e) {
						Z(n, n.return, e);
					}
				}
				break;
			case 27: t === null && r & 4 && zl(n);
			case 26:
			case 5:
				Fu(e, n), t === null && r & 4 && Nl(n), r & 512 && El(n, n.return);
				break;
			case 12:
				Fu(e, n);
				break;
			case 31:
				Fu(e, n), r & 4 && wu(e, n);
				break;
			case 13:
				Fu(e, n), r & 4 && Tu(e, n), r & 64 && (e = n.memoizedState, e !== null && (e = e.dehydrated, e !== null && (n = _f.bind(null, n), cm(e, n))));
				break;
			case 22:
				if (r = n.memoizedState !== null || au, !r) {
					var a = t !== null && t.memoizedState !== null || W;
					t = au, i = W, au = r, (W = a) && !i ? (r = 2, n.subtreeFlags & 8772 && (r |= 1), Lu(e, n, r)) : Fu(e, n), au = t, W = i;
				}
				break;
			case 30:
				Fu(e, n), r & 512 && El(n, n.return);
				break;
			case 7: r & 512 && El(n, n.return);
			default: Fu(e, n);
		}
	}
	function _u(e, t) {
		for (e = e.child; e !== null;) vu(e, t), e = e.sibling;
	}
	function vu(e, t) {
		switch (e.tag) {
			case 5:
			case 26:
				try {
					var n = e.stateNode;
					if (t) {
						var r = n.style;
						typeof r.setProperty == "function" ? r.setProperty("display", "none", "important") : r.display = "none";
					} else {
						var i = e.stateNode, a = e.memoizedProps.style, o = a != null && a.hasOwnProperty("display") ? a.display : null;
						i.style.display = o == null || typeof o == "boolean" ? "" : ("" + o).trim();
					}
				} catch (t) {
					Z(e, e.return, t);
				}
				yu(e, t);
				break;
			case 6:
				try {
					e.stateNode.nodeValue = t ? "" : e.memoizedProps, R = !0;
				} catch (t) {
					Z(e, e.return, t);
				}
				break;
			case 18:
				try {
					var s = e.stateNode;
					t ? wp(s, !0) : wp(e.stateNode, !1);
				} catch (t) {
					Z(e, e.return, t);
				}
				break;
			case 22:
			case 23:
				e.memoizedState === null && _u(e, t);
				break;
			default: _u(e, t);
		}
	}
	function yu(e, t) {
		if (e.subtreeFlags & 67108864) for (e = e.child; e !== null;) {
			e: {
				var n = e, r = t;
				switch (n.tag) {
					case 4:
						vu(n, r);
						break e;
					case 22:
						n.memoizedState === null && yu(n, r);
						break e;
					default: yu(n, r);
				}
			}
			e = e.sibling;
		}
	}
	function bu(e) {
		var t = e.alternate;
		t !== null && (e.alternate = null, bu(t)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (t = e.stateNode, t !== null && Mt(t)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
	}
	var G = null, xu = !1;
	function Su(e, t, n) {
		for (n = n.child; n !== null;) Cu(e, t, n), n = n.sibling;
	}
	function Cu(e, t, n) {
		if (Qe && typeof Qe.onCommitFiberUnmount == "function") try {
			Qe.onCommitFiberUnmount(Ze, n);
		} catch {}
		switch (n.tag) {
			case 26:
				W || Dl(n, t), Su(e, t, n), n.memoizedState ? n.memoizedState.count-- : n.stateNode && !W && (n = n.stateNode, n.parentNode.removeChild(n));
				break;
			case 27:
				W || Dl(n, t), Al(n);
				var r = G, i = xu;
				Sp(n.type) && (G = n.stateNode, xu = !1), Su(e, t, n), gm(n.stateNode, n.type, n.memoizedProps), G = r, xu = i;
				break;
			case 5: W || Dl(n, t), Al(n);
			case 6:
				if (n.tag === 6 && Al(n), r = G, i = xu, G = null, Su(e, t, n), G = r, xu = i, G !== null) {
					if (xu) try {
						(G.nodeType === 9 ? G.body : G.nodeName === "HTML" ? G.ownerDocument.body : G).removeChild(n.stateNode), R = !0;
					} catch (e) {
						Z(n, t, e);
					}
					else try {
						G.removeChild(n.stateNode), R = !0;
					} catch (e) {
						Z(n, t, e);
					}
				}
				break;
			case 18:
				G !== null && (xu ? (e = G, Cp(e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, n.stateNode), Hh(e)) : Cp(G, n.stateNode));
				break;
			case 4:
				r = G, i = xu, G = n.stateNode.containerInfo, xu = !0, Su(e, t, n), G = r, xu = i;
				break;
			case 0:
			case 11:
			case 14:
			case 15:
				Cl(2, n, t), W || Cl(4, n, t), Su(e, t, n);
				break;
			case 1:
				W || (Dl(n, t), r = n.stateNode, typeof r.componentWillUnmount == "function" && Tl(n, t, r)), Su(e, t, n);
				break;
			case 21:
				Su(e, t, n);
				break;
			case 22:
				W = (r = W) || n.memoizedState !== null, Su(e, t, n), W = r;
				break;
			case 30:
				Dl(n, t), Su(e, t, n);
				break;
			case 7:
				W || Dl(n, t), Su(e, t, n);
				break;
			default: Su(e, t, n);
		}
	}
	function wu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null))) {
			e = e.dehydrated;
			try {
				Hh(e);
			} catch (e) {
				Z(t, t.return, e);
			}
		}
	}
	function Tu(e, t) {
		if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null)))) try {
			Hh(e);
		} catch (e) {
			Z(t, t.return, e);
		}
	}
	function Eu(e) {
		switch (e.tag) {
			case 31:
			case 13:
			case 19:
				var t = e.stateNode;
				return t === null && (t = e.stateNode = new cu()), t;
			case 22: return e = e.stateNode, t = e._retryCache, t === null && (t = e._retryCache = new cu()), t;
			default: throw Error(s(435, e.tag));
		}
	}
	function Du(e, t) {
		var n = Eu(e);
		t.forEach(function(t) {
			if (!n.has(t)) {
				n.add(t);
				var r = vf.bind(null, e, t);
				t.then(r, r);
			}
		});
	}
	function Ou(e, t, n) {
		var r = t.deletions;
		if (r !== null) for (var i = 0; i < r.length; i++) {
			var a = r[i], o = e, c = t, l = c;
			e: for (; l !== null;) {
				switch (l.tag) {
					case 27:
						if (Sp(l.type)) {
							G = l.stateNode, xu = !1;
							break e;
						}
						break;
					case 5:
						G = l.stateNode, xu = !1;
						break e;
					case 3:
					case 4:
						G = l.stateNode.containerInfo, xu = !0;
						break e;
				}
				l = l.return;
			}
			if (G === null) throw Error(s(160));
			Cu(o, c, a), G = null, xu = !1, o = a.alternate, o !== null && (o.return = null), a.return = null;
		}
		if (t.subtreeFlags & 13886) for (t = t.child; t !== null;) Au(t, e, n), t = t.sibling;
	}
	var ku = null;
	function Au(e, t, n) {
		var r = e.alternate, i = e.flags;
		switch (e.tag) {
			case 0:
			case 11:
			case 14:
			case 15:
				if (i & 4 && (r = e.updateQueue, r = r === null ? null : r.events, r !== null)) for (var a = 0; a < r.length; a++) {
					var o = r[a];
					o.ref.impl = o.nextImpl;
				}
				Ou(t, e, n), ju(e), i & 4 && (Cl(3, e, e.return), Sl(3, e), Cl(5, e, e.return));
				break;
			case 1:
				Ou(t, e, n), ju(e), i & 512 && (W || r === null || Dl(r, r.return)), i & 64 && au && (e = e.updateQueue, e !== null && (t = e.callbacks, t !== null && (n = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = n === null ? t : n.concat(t))));
				break;
			case 26:
				if (a = ku, Ou(t, e, n), ju(e), i & 512 && (W || r === null || Dl(r, r.return)), i & 4) {
					if (i = r === null ? null : r.memoizedState, n = e.memoizedState, r === null) {
						if (n === null) {
							if (e.stateNode === null) {
								if (au) e.stateNode = fp(e.type, e.memoizedProps, t.containerInfo, e);
								else {
									e: {
										t = e.type, n = e.memoizedProps, i = a.ownerDocument || a;
										t: switch (t) {
											case "title":
												r = i.getElementsByTagName("title")[0], (!r || r[At] || r[Ct] || r.namespaceURI === "http://www.w3.org/2000/svg" || r.hasAttribute("itemprop")) && (r = i.createElement(t), i.head.insertBefore(r, i.querySelector("head > title"))), np(r, t, n), r[Ct] = e, Lt(r), t = r;
												break e;
											case "link":
												if (a = Gm("link", "href", i).get(t + (n.href || ""))) {
													for (o = 0; o < a.length; o++) if (r = a[o], r.getAttribute("href") === (n.href == null || n.href === "" ? null : n.href) && r.getAttribute("rel") === (n.rel == null ? null : n.rel) && r.getAttribute("title") === (n.title == null ? null : n.title) && r.getAttribute("crossorigin") === (n.crossOrigin == null ? null : n.crossOrigin)) {
														a.splice(o, 1);
														break t;
													}
												}
												r = i.createElement(t), np(r, t, n), i.head.appendChild(r);
												break;
											case "meta":
												if (a = Gm("meta", "content", i).get(t + (n.content || ""))) {
													for (o = 0; o < a.length; o++) if (r = a[o], r.getAttribute("content") === (n.content == null ? null : "" + n.content) && r.getAttribute("name") === (n.name == null ? null : n.name) && r.getAttribute("property") === (n.property == null ? null : n.property) && r.getAttribute("http-equiv") === (n.httpEquiv == null ? null : n.httpEquiv) && r.getAttribute("charset") === (n.charSet == null ? null : n.charSet)) {
														a.splice(o, 1);
														break t;
													}
												}
												r = i.createElement(t), np(r, t, n), i.head.appendChild(r);
												break;
											default: throw Error(s(468, t));
										}
										r[Ct] = e, Lt(r), t = r;
									}
									e.stateNode = t;
								}
							} else au || Km(a, e.type, e.stateNode);
						} else e.stateNode = Bm(a, n, e.memoizedProps);
					} else i === n ? n === null && e.stateNode !== null && Pl(e, e.memoizedProps, r.memoizedProps) : (i === null ? (t = r.stateNode, t === null || W || t.parentNode.removeChild(t)) : i.count--, n === null ? au || Km(a, e.type, e.stateNode) : Bm(a, n, e.memoizedProps));
				}
				break;
			case 27:
				Ou(t, e, n), ju(e), i & 512 && (W || r === null || Dl(r, r.return)), r !== null && i & 4 && Pl(e, e.memoizedProps, r.memoizedProps);
				break;
			case 5:
				if (a = ou, ou = !1, Ou(t, e, n), ou = a, ju(e), i & 512 && (W || r === null || Dl(r, r.return)), e.flags & 32) {
					t = e.stateNode;
					try {
						dn(t, ""), R = !0;
					} catch (t) {
						Z(e, e.return, t);
					}
				}
				i & 4 && e.stateNode != null && (t = e.memoizedProps, Pl(e, t, r === null ? t : r.memoizedProps)), i & 1024 && (su = !0);
				break;
			case 6:
				if (Ou(t, e, n), ju(e), i & 4) {
					if (e.stateNode === null) throw Error(s(162));
					t = e.memoizedProps, n = e.stateNode;
					try {
						n.nodeValue = t, R = !0;
					} catch (t) {
						Z(e, e.return, t);
					}
				}
				break;
			case 3:
				if (R = !1, Wm = null, a = ku, ku = bm(t.containerInfo), Ou(t, e, n), ku = a, ju(e), i & 4 && r !== null && r.memoizedState.isDehydrated) try {
					Hh(t.containerInfo);
				} catch (t) {
					Z(e, e.return, t);
				}
				su && (su = !1, Mu(e)), R = !1;
				break;
			case 4:
				i = ou, ou = au, r = qt(), a = ku, ku = bm(e.stateNode.containerInfo), Ou(t, e, n), ju(e), ku = a, R && du && (fu = !0), R = r, ou = i;
				break;
			case 12:
				Ou(t, e, n), ju(e);
				break;
			case 31:
				Ou(t, e, n), ju(e), i & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 13:
				Ou(t, e, n), ju(e), e.child.flags & 8192 && e.memoizedState !== null != (r !== null && r.memoizedState !== null) && (md = Ue()), i & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 22:
				a = e.memoizedState !== null, o = r !== null && r.memoizedState !== null;
				var c = au, l = W, u = ou;
				au = c || a, ou = u || a, W = l || o, Ou(t, e, n), W = l, ou = u, au = c, ju(e), i & 8192 && (t = e.stateNode, t._visibility = a ? t._visibility & -2 : t._visibility | 1, !a || r === null || o || au || W || (t = o || W, n = au, r = W, au = a || au, W = t, Iu(e, 2), au = n, W = r), !a && ou || _u(e, a)), i & 4 && (t = e.updateQueue, t !== null && (n = t.retryQueue, n !== null && (t.retryQueue = null, Du(e, n))));
				break;
			case 19:
				Ou(t, e, n), ju(e), i & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Du(e, t)));
				break;
			case 30:
				i & 512 && (W || r === null || Dl(r, r.return)), i = qt(), a = du, o = (n & 335544064) === n, c = e.memoizedProps, du = o && bi(c.default, c.update) !== "none", Ou(t, e, n), ju(e), o && r !== null && R && (e.flags |= 4), du = a, R = i;
				break;
			case 21: break;
			case 7: i & 512 && (W || r === null || Dl(r, r.return)), r && r.stateNode !== null && (r.stateNode._fragmentFiber = e);
			default: Ou(t, e, n), ju(e);
		}
	}
	function ju(e) {
		var t = e.flags;
		if (t & 2) {
			try {
				for (var n, r = e.return; r !== null;) {
					if (Fl(r)) {
						n = r;
						break;
					}
					r = r.return;
				}
				r = null;
				for (var i = e.return; i !== null;) {
					if (Ml(i)) {
						var a = i.stateNode;
						r === null ? r = [a] : r.push(a);
					}
					if (jl(i)) break;
					i = i.return;
				}
				var o = r;
				if (n == null) throw Error(s(160));
				switch (n.tag) {
					case 27:
						var c = n.stateNode;
						Rl(e, Il(e), c, o);
						break;
					case 5:
						var l = n.stateNode;
						n.flags & 32 && (dn(l, ""), n.flags &= -33), Rl(e, Il(e), l, o);
						break;
					case 3:
					case 4:
						var u = n.stateNode.containerInfo;
						Ll(e, Il(e), u, o);
						break;
					default: throw Error(s(161));
				}
			} catch (t) {
				Z(e, e.return, t);
			}
			e.flags &= -3;
		}
		t & 4096 && (e.flags &= -4097);
	}
	function Mu(e) {
		if (e.subtreeFlags & 1024) for (e = e.child; e !== null;) {
			var t = e;
			Mu(t), t.tag === 5 && t.flags & 1024 && (t = t.stateNode, gh = !0, t.reset(), gh = !1), e = e.sibling;
		}
	}
	function Nu(e, t) {
		if (t.subtreeFlags & 9270) for (t = t.child; t !== null;) Pu(t, e), t = t.sibling;
		else iu(t, !1);
	}
	function Pu(e, t) {
		var n = e.alternate;
		if (n === null) Xl(e, !1);
		else switch (e.tag) {
			case 3:
				if (pu = uu = !1, Wl(), Nu(t, e), !uu && !fu) {
					if (e = Ul, e !== null) for (var r = 0; r < e.length; r += 3) {
						n = e[r];
						var i = e[r + 1];
						Ep(n, e[r + 2]), n = n.ownerDocument.documentElement, n !== null && n.animate({
							opacity: [0, 0],
							pointerEvents: ["none", "none"]
						}, {
							duration: 0,
							fill: "forwards",
							pseudoElement: "::view-transition-group(" + i + ")"
						});
					}
					e = t.containerInfo, e = e.nodeType === 9 ? e.documentElement : e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "" && (e.style.viewTransitionName = "none", e.animate({
						opacity: [0, 0],
						pointerEvents: ["none", "none"]
					}, {
						duration: 0,
						fill: "forwards",
						pseudoElement: "::view-transition-group(root)"
					}), e.animate({
						width: [0, 0],
						height: [0, 0]
					}, {
						duration: 0,
						fill: "forwards",
						pseudoElement: "::view-transition"
					})), pu = !0;
				}
				Ul = null;
				break;
			case 5:
				Nu(t, e);
				break;
			case 4:
				r = uu, uu = !1, Nu(t, e), uu && (fu = !0), uu = r;
				break;
			case 22:
				e.memoizedState === null && (n.memoizedState === null ? Nu(t, e) : Xl(e, !1));
				break;
			case 30:
				r = uu, i = Wl(), uu = !1, Nu(t, e), uu && (e.flags |= 4);
				var a = e.memoizedProps, o = e.stateNode;
				t = vi(a, o), o = vi(n.memoizedProps, o);
				var s = bi(a.default, a.update);
				s === "none" ? t = !1 : (a = n.memoizedState, n.memoizedState = null, n = e.child, Gl = 0, t = ru(e, n, t, o, s, a, !0), Gl !== (a === null ? 0 : a.length) && (e.flags |= 32)), e.flags & 4 && t ? (Nd(e, e.memoizedProps.onUpdate), Ul = i) : i !== null && (i.push.apply(i, Ul), Ul = i), uu = e.flags & 32 ? !0 : r;
				break;
			default: Nu(t, e);
		}
	}
	function Fu(e, t) {
		if (t.subtreeFlags & 8772) for (t = t.child; t !== null;) gu(e, t.alternate, t), t = t.sibling;
	}
	function Iu(e, t) {
		for (e = e.child; e !== null;) {
			var n = e, r = t;
			switch (n.tag) {
				case 0:
				case 11:
				case 14:
				case 15:
					Cl(4, n, n.return), Iu(n, r);
					break;
				case 1:
					Dl(n, n.return);
					var i = n.stateNode;
					typeof i.componentWillUnmount == "function" && Tl(n, n.return, i), Iu(n, r);
					break;
				case 27: r & 2 && gm(n.stateNode, n.type, n.memoizedProps);
				case 5:
					Dl(n, n.return), n.tag !== 5 && n.tag !== 27 || Al(n), Iu(n, r);
					break;
				case 6:
					Al(n);
					break;
				case 26:
					Dl(n, n.return), i = n.stateNode, n.memoizedState !== null || i === null || W || i.parentNode.removeChild(i), Iu(n, r);
					break;
				case 22:
					n.memoizedState === null && Iu(n, r);
					break;
				case 30:
					Dl(n, n.return), Iu(n, r);
					break;
				case 7: Dl(n, n.return);
				default: Iu(n, r);
			}
			e = e.sibling;
		}
	}
	function Lu(e, t, n) {
		for (n = t.subtreeFlags & 8772 ? n : n & -2, t = t.child; t !== null;) {
			var r = t.alternate, i = e, a = t, o = a.flags, s = !!(n & 1);
			switch (a.tag) {
				case 0:
				case 11:
				case 15:
					Lu(i, a, n), Sl(4, a);
					break;
				case 1:
					if (Lu(i, a, n), r = a, i = r.stateNode, typeof i.componentDidMount == "function") try {
						i.componentDidMount();
					} catch (e) {
						Z(r, r.return, e);
					}
					if (r = a, i = r.updateQueue, i !== null) {
						var c = r.stateNode;
						try {
							var l = i.shared.hiddenCallbacks;
							if (l !== null) for (i.shared.hiddenCallbacks = null, i = 0; i < l.length; i++) wo(l[i], c);
						} catch (e) {
							Z(r, r.return, e);
						}
					}
					s && o & 64 && wl(a), El(a, a.return);
					break;
				case 27: n & 2 && zl(a);
				case 5:
					a.tag !== 5 && a.tag !== 27 || kl(a), Lu(i, a, n), s && r === null && o & 4 && Nl(a), El(a, a.return);
					break;
				case 6:
					kl(a);
					break;
				case 26:
					c = a.stateNode, a.memoizedState !== null || c === null || au || Km(bm(c.ownerDocument), a.type, c), Lu(i, a, n), s && r === null && o & 4 && Nl(a), El(a, a.return);
					break;
				case 12:
					Lu(i, a, n);
					break;
				case 31:
					Lu(i, a, n), s && o & 4 && wu(i, a);
					break;
				case 13:
					Lu(i, a, n), s && o & 4 && Tu(i, a);
					break;
				case 22:
					a.memoizedState === null && Lu(i, a, n), El(a, a.return);
					break;
				case 30:
					Lu(i, a, n), El(a, a.return);
					break;
				case 7: El(a, a.return);
				default: Lu(i, a, n);
			}
			t = t.sibling;
		}
	}
	function Ru(e, t) {
		var n = null;
		e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (n = e.memoizedState.cachePool.pool), e = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (e = t.memoizedState.cachePool.pool), e !== n && (e != null && e.refCount++, n != null && Na(n));
	}
	function zu(e, t) {
		e = null, t.alternate !== null && (e = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== e && (t.refCount++, e != null && Na(e));
	}
	function Bu(e, t, n, r) {
		var i = (n & 335544064) === n;
		if (t.subtreeFlags & (i ? 10262 : 10256)) for (t = t.child; t !== null;) Vu(e, t, n, r), t = t.sibling;
		else i && nu(t);
	}
	function Vu(e, t, n, r) {
		var i = (n & 335544064) === n;
		i && t.alternate === null && t.return !== null && t.return.alternate !== null && tu(t);
		var a = t.flags;
		switch (t.tag) {
			case 0:
			case 11:
			case 15:
				Bu(e, t, n, r), a & 2048 && Sl(9, t);
				break;
			case 1:
				Bu(e, t, n, r);
				break;
			case 3:
				Bu(e, t, n, r), i && pu && (e = e.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, e.style.viewTransitionName === "root" && (e.style.viewTransitionName = ""), e = e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "none" && (e.style.viewTransitionName = "")), a & 2048 && (a = null, t.alternate !== null && (a = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== a && (t.refCount++, a != null && Na(a)));
				break;
			case 12:
				if (a & 2048) {
					Bu(e, t, n, r), a = t.stateNode;
					try {
						var o = t.memoizedProps, s = o.id, c = o.onPostCommit;
						typeof c == "function" && c(s, t.alternate === null ? "mount" : "update", a.passiveEffectDuration, -0);
					} catch (e) {
						Z(t, t.return, e);
					}
				} else Bu(e, t, n, r);
				break;
			case 31:
			case 13:
				Bu(e, t, n, r);
				break;
			case 23: break;
			case 22:
				o = t.stateNode, s = t.alternate, t.memoizedState === null ? (i && s !== null && s.memoizedState !== null && tu(t), o._visibility & 2 ? Bu(e, t, n, r) : (o._visibility |= 2, Hu(e, t, n, r, !!(t.subtreeFlags & 10256) || !1))) : (i && s !== null && s.memoizedState === null && tu(s), o._visibility & 2 ? Bu(e, t, n, r) : Uu(e, t)), a & 2048 && Ru(s, t);
				break;
			case 24:
				Bu(e, t, n, r), a & 2048 && zu(t.alternate, t);
				break;
			case 30:
				i && (a = t.alternate, a !== null && (Jl(a.child, !0), Jl(t.child, !0))), Bu(e, t, n, r);
				break;
			default: Bu(e, t, n, r);
		}
	}
	function Hu(e, t, n, r, i) {
		for (i &&= !!(t.subtreeFlags & 10256) || !1, t = t.child; t !== null;) {
			var a = e, o = t, s = n, c = r, l = o.flags;
			switch (o.tag) {
				case 0:
				case 11:
				case 15:
					Hu(a, o, s, c, i), Sl(8, o);
					break;
				case 23: break;
				case 22:
					var u = o.stateNode;
					o.memoizedState === null ? (u._visibility |= 2, Hu(a, o, s, c, i)) : u._visibility & 2 ? Hu(a, o, s, c, i) : Uu(a, o), i && l & 2048 && Ru(o.alternate, o);
					break;
				case 24:
					Hu(a, o, s, c, i), i && l & 2048 && zu(o.alternate, o);
					break;
				default: Hu(a, o, s, c, i);
			}
			t = t.sibling;
		}
	}
	function Uu(e, t) {
		if (t.subtreeFlags & 10256) for (t = t.child; t !== null;) {
			var n = e, r = t, i = r.flags;
			switch (r.tag) {
				case 22:
					Uu(n, r), i & 2048 && Ru(r.alternate, r);
					break;
				case 24:
					Uu(n, r), i & 2048 && zu(r.alternate, r);
					break;
				default: Uu(n, r);
			}
			t = t.sibling;
		}
	}
	var Wu = 8192;
	function Gu(e, t, n) {
		if (e.subtreeFlags & Wu) for (e = e.child; e !== null;) Ku(e, t, n), e = e.sibling;
	}
	function Ku(e, t, n) {
		switch (e.tag) {
			case 26:
				Gu(e, t, n), e.flags & Wu && (e.memoizedState === null ? (e = e.stateNode, (t & 335544128) === t && Zm(n, e)) : Qm(n, ku, e.memoizedState, e.memoizedProps));
				break;
			case 5:
				Gu(e, t, n), e.flags & Wu && (e = e.stateNode, (t & 335544128) === t && Zm(n, e));
				break;
			case 3:
			case 4:
				var r = ku;
				ku = bm(e.stateNode.containerInfo), Gu(e, t, n), ku = r;
				break;
			case 22:
				e.memoizedState === null && (r = e.alternate, r !== null && r.memoizedState !== null ? (r = Wu, Wu = 16777216, Gu(e, t, n), Wu = r) : Gu(e, t, n));
				break;
			case 30:
				if ((e.flags & Wu) !== 0 && (r = e.memoizedProps.name, r != null && r !== "auto")) {
					var i = e.stateNode;
					i.paired = null, Vl === null && (Vl = /* @__PURE__ */ new Map()), Vl.set(r, i);
				}
				Gu(e, t, n);
				break;
			default: Gu(e, t, n);
		}
	}
	function qu(e) {
		var t = e.alternate;
		if (t !== null && (e = t.child, e !== null)) {
			t.child = null;
			do
				t = e.sibling, e.sibling = null, e = t;
			while (e !== null);
		}
	}
	function Ju(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				lu = r, Zu(r, e);
			}
			qu(e);
		}
		if (e.subtreeFlags & 10256) for (e = e.child; e !== null;) Yu(e), e = e.sibling;
	}
	function Yu(e) {
		switch (e.tag) {
			case 0:
			case 11:
			case 15:
				Ju(e), e.flags & 2048 && Cl(9, e, e.return);
				break;
			case 3:
			case 12:
				Ju(e);
				break;
			case 22:
				var t = e.stateNode;
				e.memoizedState !== null && t._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (t._visibility &= -3, Xu(e)) : Ju(e);
				break;
			default: Ju(e);
		}
	}
	function Xu(e) {
		var t = e.deletions;
		if (e.flags & 16) {
			if (t !== null) for (var n = 0; n < t.length; n++) {
				var r = t[n];
				lu = r, Zu(r, e);
			}
			qu(e);
		}
		for (e = e.child; e !== null;) {
			switch (t = e, t.tag) {
				case 0:
				case 11:
				case 15:
					Cl(8, t, t.return), Xu(t);
					break;
				case 22:
					n = t.stateNode, n._visibility & 2 && (n._visibility &= -3, Xu(t));
					break;
				default: Xu(t);
			}
			e = e.sibling;
		}
	}
	function Zu(e, t) {
		for (; lu !== null;) {
			var n = lu;
			switch (n.tag) {
				case 0:
				case 11:
				case 15:
					Cl(8, n, t);
					break;
				case 23:
				case 22:
					if (n.memoizedState !== null && n.memoizedState.cachePool !== null) {
						var r = n.memoizedState.cachePool.pool;
						r != null && r.refCount++;
					}
					break;
				case 24: Na(n.memoizedState.cache);
			}
			if (r = n.child, r !== null) r.return = n, lu = r;
			else for (n = e; lu !== null;) {
				r = lu;
				var i = r.sibling, a = r.return;
				if (bu(r), r === n) {
					lu = null;
					break;
				}
				if (i !== null) {
					i.return = a, lu = i;
					break;
				}
				lu = a;
			}
		}
	}
	var Qu = {
		getCacheForType: function(e) {
			var t = Ta(ja), n = t.data.get(e);
			return n === void 0 && (n = e(), t.data.set(e, n)), n;
		},
		cacheSignal: function() {
			return Ta(ja).controller.signal;
		}
	}, $u = typeof WeakMap == "function" ? WeakMap : Map, K = 0, q = null, J = null, Y = 0, X = 0, ed = null, td = !1, nd = !1, rd = !1, id = 0, ad = 0, od = 0, sd = 0, cd = 0, ld = 0, ud = 0, dd = null, fd = null, pd = !1, md = 0, hd = 0, gd = 1e400, _d = null, vd = null, yd = 0, bd = null, xd = null, Sd = 0, Cd = 0, wd = null, Td = null, Ed = null, Dd = null, Od = null, kd = 0, Ad = null;
	function jd() {
		return K & 2 && Y !== 0 ? Y & -Y : N.T === null ? bt() : Pf();
	}
	function Md() {
		if (ld === 0) {
			if (!(Y & 536870912) || B) {
				var e = L;
				L <<= 1, !(L & 3932160) && (L = 262144), ld = e;
			} else ld = 536870912;
		}
		return e = jo.current, e !== null && (e.flags |= 32), ld;
	}
	function Nd(e, t) {
		if (t != null) {
			var n = e.stateNode, r = n.ref;
			r === null && (r = n.ref = Pp(vi(e.memoizedProps, n))), Dd === null && (Dd = []), Dd.push(t.bind(null, r));
		}
	}
	function Pd(e, t, n) {
		(e === q && (X === 2 || X === 9) || e.cancelPendingCommit !== null) && (Vd(e, 0), Rd(e, Y, ld, !1)), pt(e, n), K & 2 && e === q || (e === q && (!(K & 2) && (sd |= n), ad === 4 && Rd(e, Y, ld, !1)), Ef(e));
	}
	function Fd(e, t, n) {
		if (K & 6) throw Error(s(327));
		var r = !n && !(t & 127) && (t & e.expiredLanes) === 0 || ct(e, t), i = r ? Yd(e, t) : qd(e, t, !0), a = r;
		do {
			if (i === 0) {
				nd && !r && Rd(e, t, 0, !1);
				break;
			}
			if (n = e.current.alternate, a && !Ld(n)) i = qd(e, t, !1), a = !1;
			else {
				if (i === 2) {
					if (a = t, e.errorRecoveryDisabledLanes & a) var o = 0;
					else o = e.pendingLanes & -536870913, o = o === 0 ? o & 536870912 ? 536870912 : 0 : o;
					if (o !== 0) {
						t = o;
						e: {
							var c = e;
							i = dd;
							var l = c.current.memoizedState.isDehydrated;
							if (l && (Vd(c, o).flags |= 256), o = qd(c, o, !1), o !== 2 && o !== 6) {
								if (rd && !l) {
									c.errorRecoveryDisabledLanes |= a, sd |= a, i = 4;
									break e;
								}
								a = fd, fd = i, a !== null && (fd === null ? fd = a : fd.push.apply(fd, a));
							}
							i = o;
						}
						if (a = !1, i !== 2) continue;
					}
				}
				if (i === 1) {
					Vd(e, 0), Rd(e, t, 0, !0);
					break;
				}
				e: {
					switch (r = e, a = i) {
						case 0:
						case 1: throw Error(s(345));
						case 4: if ((t & 4194048) !== t && (t & 62914560) !== t) break;
						case 6:
							Rd(r, t, ld, !td);
							break e;
						case 2:
							fd = null;
							break;
						case 3:
						case 5: break;
						default: throw Error(s(329));
					}
					if ((t & 62914560) === t && (i = md + 300 - Ue(), 10 < i)) {
						if (Rd(r, t, ld, !td), st(r, 0, !0) !== 0) break e;
						Sd = t, r.timeoutHandle = gp(Id.bind(null, r, n, fd, _d, pd, t, ld, sd, ud, td, a, "Throttled", -0, 0), i);
						break e;
					}
					Id(r, n, fd, _d, pd, t, ld, sd, ud, td, a, null, -0, 0);
				}
				break;
			}
		} while (1);
		Ef(e);
	}
	function Id(e, t, n, r, i, a, o, s, c, l, u, d, f, p) {
		e.timeoutHandle = -1;
		var m = t.subtreeFlags, h = (a & 335544064) === a;
		d = null, (h || m & 8192 || (m & 16785408) == 16785408) && (d = {
			stylesheets: null,
			count: 0,
			imgCount: 0,
			imgBytes: 0,
			suspenseyImages: [],
			waitingForImages: !0,
			waitingForViewTransition: !1,
			unsuspend: yn
		}, Vl = null, Ku(t, a, d), h && (m = d, h = e.containerInfo, h = (h.nodeType === 9 ? h : h.ownerDocument).__reactViewTransition, h != null && (m.count++, m.waitingForViewTransition = !0, m = nh.bind(m), h.finished.then(m, m))), m = (a & 62914560) === a ? md - Ue() : (a & 4194048) === a ? hd - Ue() : 0, m = eh(d, m), m !== null) ? (Sd = a, e.cancelPendingCommit = m(nf.bind(null, e, t, a, n, r, i, o, s, c, l, u, d, null, f, p)), Rd(e, a, o, !l)) : nf(e, t, a, n, r, i, o, s, c, l, u, d);
	}
	function Ld(e) {
		for (var t = e;;) {
			var n = t.tag;
			if ((n === 0 || n === 11 || n === 15) && t.flags & 16384 && (n = t.updateQueue, n !== null && (n = n.stores, n !== null))) for (var r = 0; r < n.length; r++) {
				var i = n[r], a = i.getSnapshot;
				i = i.value;
				try {
					if (!Hr(a(), i)) return !1;
				} catch {
					return !1;
				}
			}
			if (n = t.child, t.subtreeFlags & 16384 && n !== null) n.return = t, t = n;
			else {
				if (t === e) break;
				for (; t.sibling === null;) {
					if (t.return === null || t.return === e) return !0;
					t = t.return;
				}
				t.sibling.return = t.return, t = t.sibling;
			}
		}
		return !0;
	}
	function Rd(e, t, n, r) {
		t = lt(e, t), t &= ~cd, t &= ~sd, e.suspendedLanes |= t, e.pingedLanes &= ~t, r && (e.warmLanes |= t), r = e.expirationTimes;
		for (var i = t; 0 < i;) {
			var a = 31 - et(i), o = 1 << a;
			r[a] = -1, i &= ~o;
		}
		n !== 0 && ht(e, n, t);
	}
	function zd() {
		return K & 6 ? !0 : (Df(0, !1), !1);
	}
	function Bd() {
		if (J !== null) {
			if (X === 0) var e = J.return;
			else e = J, _a = ga = null, as(e), ao = null, oo = 0, e = J;
			for (; e !== null;) xl(e.alternate, e), e = e.return;
			J = null;
		}
	}
	function Vd(e, t) {
		var n = e.timeoutHandle;
		return n !== -1 && (e.timeoutHandle = -1, _p(n)), n = e.cancelPendingCommit, n !== null && (e.cancelPendingCommit = null, n()), Sd = 0, Bd(), q = e, J = n = Fi(e.current, null), Y = t, X = 0, ed = null, td = !1, nd = ct(e, t), rd = !1, ud = ld = cd = sd = od = ad = 0, fd = dd = null, pd = !1, id = lt(e, t), Ti(), n;
	}
	function Hd(e, t) {
		V = null, N.H = hc, t === Ya || t === Za ? (t = ro(), X = 3) : t === Xa ? (t = ro(), X = 4) : X = t === Nc ? 8 : typeof t == "object" && t && typeof t.then == "function" ? 6 : 1, ed = t, J === null && (ad = 1, Dc(e, Ui(t, e.current)));
	}
	function Ud() {
		var e = jo.current;
		return e === null ? !0 : (Y & 4194048) === Y ? Mo === null : (Y & 62914560) === Y || Y & 536870912 ? e === Mo : !1;
	}
	function Wd() {
		var e = N.H;
		return N.H = hc, e === null ? hc : e;
	}
	function Gd() {
		var e = N.A;
		return N.A = Qu, e;
	}
	function Kd() {
		ad = 4, td || (Y & 4194048) !== Y && jo.current !== null || (nd = !0), !(od & 0x7ffffff) && !(sd & 0x7ffffff) || q === null || Rd(q, Y, ld, !1);
	}
	function qd(e, t, n) {
		var r = K;
		K |= 2;
		var i = Wd(), a = Gd();
		(q !== e || Y !== t) && (_d = null, Vd(e, t)), t = !1;
		var o = ad;
		e: do
			try {
				if (X !== 0 && J !== null) {
					var s = J, c = ed;
					switch (X) {
						case 8:
							Bd(), o = 6;
							break e;
						case 3:
						case 2:
						case 9:
						case 6:
							jo.current === null && (t = !0);
							var l = X;
							if (X = 0, ed = null, $d(e, s, c, l), n && nd) {
								o = 0;
								break e;
							}
							break;
						default: l = X, X = 0, ed = null, $d(e, s, c, l);
					}
				}
				Jd(), o = ad;
				break;
			} catch (t) {
				Hd(e, t);
			}
		while (1);
		return t && e.shellSuspendCounter++, _a = ga = null, K = r, N.H = i, N.A = a, J === null && (q = null, Y = 0, Ti()), o;
	}
	function Jd() {
		for (; J !== null;) Zd(J);
	}
	function Yd(e, t) {
		var n = K;
		K |= 2;
		var r = Wd(), i = Gd();
		q !== e || Y !== t ? (_d = null, gd = Ue() + 500, Vd(e, t)) : nd = ct(e, t);
		e: do
			try {
				if (X !== 0 && J !== null) {
					t = J;
					var a = ed;
					t: switch (X) {
						case 1:
							X = 0, ed = null, $d(e, t, a, 1);
							break;
						case 2:
						case 9:
							if ($a(a)) {
								X = 0, ed = null, Qd(t);
								break;
							}
							t = function() {
								X !== 2 && X !== 9 || q !== e || (X = 7), Ef(e);
							}, a.then(t, t);
							break e;
						case 3:
							X = 7;
							break e;
						case 4:
							X = 5;
							break e;
						case 7:
							$a(a) ? (X = 0, ed = null, Qd(t)) : (X = 0, ed = null, $d(e, t, a, 7));
							break;
						case 5:
							var o = null;
							switch (J.tag) {
								case 26: o = J.memoizedState;
								case 5:
								case 27:
									var c = J;
									if (o ? Ym(o) : c.stateNode.complete) {
										X = 0, ed = null;
										var l = c.sibling;
										if (l !== null) J = l;
										else {
											var u = c.return;
											u === null ? J = null : (J = u, ef(u));
										}
										break t;
									}
							}
							X = 0, ed = null, $d(e, t, a, 5);
							break;
						case 6:
							X = 0, ed = null, $d(e, t, a, 6);
							break;
						case 8:
							Bd(), ad = 6;
							break e;
						default: throw Error(s(462));
					}
				}
				Xd();
				break;
			} catch (t) {
				Hd(e, t);
			}
		while (1);
		return _a = ga = null, N.H = r, N.A = i, K = n, J === null ? (q = null, Y = 0, Ti(), ad) : 0;
	}
	function Xd() {
		for (; J !== null && !Ve();) Zd(J);
	}
	function Zd(e) {
		var t = pl(e.alternate, e, id);
		e.memoizedProps = e.pendingProps, t === null ? ef(e) : J = t;
	}
	function Qd(e) {
		var t = e, n = t.alternate;
		switch (t.tag) {
			case 15:
			case 0:
				t = qc(n, t, t.pendingProps, t.type, void 0, Y);
				break;
			case 11:
				t = qc(n, t, t.pendingProps, t.type.render, t.ref, Y);
				break;
			case 5:
				as(t);
				var r = t;
				r === ia && (B ? (ua(r), r.tag === 5 && r.stateNode != null && (z = r.stateNode)) : (ua(r), B = !0));
			default: xl(n, t), t = J = Ii(t, id), t = pl(n, t, id);
		}
		e.memoizedProps = e.pendingProps, t === null ? ef(e) : J = t;
	}
	function $d(e, t, n, r) {
		_a = ga = null, as(t), ao = null, oo = 0;
		var i = t.return;
		try {
			if (Mc(e, i, t, n, Y)) {
				ad = 1, Dc(e, Ui(n, e.current)), J = null;
				return;
			}
		} catch (t) {
			if (i !== null) throw J = i, t;
			ad = 1, Dc(e, Ui(n, e.current)), J = null;
			return;
		}
		t.flags & 32768 ? (B || r === 1 ? e = !0 : nd || Y & 536870912 ? e = !1 : (td = e = !0, (r === 2 || r === 9 || r === 3 || r === 6) && (r = jo.current, r !== null && r.tag === 13 && (r.flags |= 16384))), tf(t, e)) : ef(t);
	}
	function ef(e) {
		var t = e;
		do {
			if (t.flags & 32768) {
				tf(t, td);
				return;
			}
			e = t.return;
			var n = yl(t.alternate, t, id);
			if (n !== null) {
				J = n;
				return;
			}
			if (t = t.sibling, t !== null) {
				J = t;
				return;
			}
			J = t = e;
		} while (t !== null);
		ad === 0 && (ad = 5);
	}
	function tf(e, t) {
		do {
			var n = bl(e.alternate, e);
			if (n !== null) {
				n.flags &= 32767, J = n;
				return;
			}
			if (n = e.return, n !== null && (n.flags |= 32768, n.subtreeFlags = 0, n.deletions = null), !t && (e = e.sibling, e !== null)) {
				J = e;
				return;
			}
			J = e = n;
		} while (e !== null);
		ad = 6, J = null;
	}
	function nf(e, t, n, r, i, a, o, c, l, u, d, f) {
		e.cancelPendingCommit = null;
		do
			df();
		while (yd !== 0);
		if (K & 6) throw Error(s(327));
		if (t !== null) {
			if (t === e.current) throw Error(s(177));
			e === q && (J = q = null, Y = 0), xd = t, bd = e, Sd = n, wd = i, Td = r, rf(e, t, n, o, c, l, f);
		}
	}
	function rf(e, t, n, r, i, a, o) {
		var s = t.lanes | t.childLanes;
		if (Cd = s, s |= wi, mt(e, n, s, r, i, a), Dd = null, (n & 335544064) === n ? (Od = Ia(e), r = 10262) : (Od = null, r = 10256), (t.subtreeFlags & r) !== 0 || (t.flags & r) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, yf(Ke, function() {
			return ff(), null;
		})) : (e.callbackNode = null, e.callbackPriority = 0), Bl = !1, r = !!(t.flags & 13878), t.subtreeFlags & 13878 || r) {
			r = N.T, N.T = null, i = P.p, P.p = 2, a = K, K |= 4;
			try {
				mu(e, t, n);
			} finally {
				K = a, P.p = i, N.T = r;
			}
		}
		yd = 1, Bl ? Ed = Mp(o, e.containerInfo, Od, sf, cf, of, lf, ff, af, null, null) : (sf(), cf(), lf());
	}
	function af(e) {
		yd !== 0 && (0, bd.onRecoverableError)(e, { componentStack: null });
	}
	function of() {
		yd === 3 && (yd = 0, Pu(xd, bd), yd = 4);
	}
	function sf() {
		if (yd === 1) {
			yd = 0;
			var e = bd, t = xd, n = Sd, r = !!(t.flags & 13878);
			if (t.subtreeFlags & 13878 || r) {
				r = N.T, N.T = null;
				var i = P.p;
				P.p = 2;
				var a = K;
				K |= 4;
				try {
					du = fu = !1, Au(t, e, n), n = cp;
					var o = Jr(e.containerInfo), s = n.focusedElem, c = n.selectionRange;
					if (o !== s && s && s.ownerDocument && qr(s.ownerDocument.documentElement, s)) {
						if (c !== null && Yr(s)) {
							var l = c.start, u = c.end;
							if (u === void 0 && (u = l), "selectionStart" in s) s.selectionStart = l, s.selectionEnd = Math.min(u, s.value.length);
							else {
								var d = s.ownerDocument || document, f = d && d.defaultView || window;
								if (f.getSelection) {
									var p = f.getSelection(), m = s.textContent.length, h = Math.min(c.start, m), g = c.end === void 0 ? h : Math.min(c.end, m);
									!p.extend && h > g && (o = g, g = h, h = o);
									var _ = Kr(s, h), v = Kr(s, g);
									if (_ && v && (p.rangeCount !== 1 || p.anchorNode !== _.node || p.anchorOffset !== _.offset || p.focusNode !== v.node || p.focusOffset !== v.offset)) {
										var y = d.createRange();
										y.setStart(_.node, _.offset), p.removeAllRanges(), h > g ? (p.addRange(y), p.extend(v.node, v.offset)) : (y.setEnd(v.node, v.offset), p.addRange(y));
									}
								}
							}
						}
						for (d = [], p = s; p = p.parentNode;) p.nodeType === 1 && d.push({
							element: p,
							left: p.scrollLeft,
							top: p.scrollTop
						});
						for (typeof s.focus == "function" && s.focus(), s = 0; s < d.length; s++) {
							var b = d[s];
							b.element.scrollLeft = b.left, b.element.scrollTop = b.top;
						}
					}
					gh = !!sp, cp = sp = null;
				} finally {
					K = a, P.p = i, N.T = r;
				}
			}
			e.current = t, yd = 2;
		}
	}
	function cf() {
		if (yd === 2) {
			yd = 0;
			var e = bd, t = xd, n = !!(t.flags & 8772);
			if (t.subtreeFlags & 8772 || n) {
				n = N.T, N.T = null;
				var r = P.p;
				P.p = 2;
				var i = K;
				K |= 4;
				try {
					gu(e, t.alternate, t);
				} finally {
					K = i, P.p = r, N.T = n;
				}
			}
			yd = 3;
		}
	}
	function lf() {
		if (yd === 4 || yd === 3) {
			yd = 0;
			var e = Ed;
			Ed = null, He();
			var t = bd, n = xd, r = Sd, i = Td, a = (r & 335544064) === r ? 10262 : 10256;
			if ((n.subtreeFlags & a) !== 0 || (n.flags & a) !== 0 ? yd = 5 : (yd = 0, xd = bd = null, uf(t, t.pendingLanes)), a = t.pendingLanes, a === 0 && (vd = null), yt(r), n = n.stateNode, Qe && typeof Qe.onCommitFiberRoot == "function") try {
				Qe.onCommitFiberRoot(Ze, n, void 0, (n.current.flags & 128) == 128);
			} catch {}
			if (i !== null) {
				n = N.T, a = P.p, P.p = 2, N.T = null;
				try {
					for (var o = t.onRecoverableError, s = 0; s < i.length; s++) {
						var c = i[s];
						o(c.value, { componentStack: c.stack });
					}
				} finally {
					N.T = n, P.p = a;
				}
			}
			if (i = Dd, o = Od, Od = null, i !== null && (Dd = null, o === null && (o = []), e !== null)) for (c = 0; c < i.length; c++) n = (0, i[c])(o), n !== void 0 && e.finished.finally(n);
			Sd & 3 && df(), Ef(t), a = t.pendingLanes, r & 261930 && a & 42 ? t === Ad ? kd++ : (kd = 0, Ad = t) : (kd = 0, Ad = null), Df(0, !1);
		}
	}
	function uf(e, t) {
		(e.pooledCacheLanes &= t) === 0 && (t = e.pooledCache, t != null && (e.pooledCache = null, Na(t)));
	}
	function df() {
		return Ed !== null && (Ed.skipTransition(), Ed = null), sf(), cf(), lf(), ff();
	}
	function ff() {
		if (yd !== 5) return !1;
		var e = bd, t = Cd;
		Cd = 0;
		var n = yt(Sd), r = N.T, i = P.p;
		try {
			P.p = 32 > n ? 32 : n, N.T = null, n = wd, wd = null;
			var a = bd, o = Sd;
			if (yd = 0, xd = bd = null, Sd = 0, K & 6) throw Error(s(331));
			var c = K;
			if (K |= 4, Yu(a.current), Vu(a, a.current, o, n), K = c, Df(0, !1), Qe && typeof Qe.onPostCommitFiberRoot == "function") try {
				Qe.onPostCommitFiberRoot(Ze, a);
			} catch {}
			return !0;
		} finally {
			P.p = i, N.T = r, uf(e, t);
		}
	}
	function pf(e, t, n) {
		t = Ui(n, t), t = kc(e.stateNode, t, 2), e = vo(e, t, 2), e !== null && (pt(e, 2), Ef(e));
	}
	function Z(e, t, n) {
		if (e.tag === 3) pf(e, e, n);
		else for (; t !== null;) {
			if (t.tag === 3) {
				pf(t, e, n);
				break;
			}
			if (t.tag === 1) {
				var r = t.stateNode;
				if (typeof t.type.getDerivedStateFromError == "function" || typeof r.componentDidCatch == "function" && (vd === null || !vd.has(r))) {
					e = Ui(n, e), n = Ac(2), r = vo(t, n, 2), r !== null && (jc(n, r, t, e), pt(r, 2), Ef(r));
					break;
				}
			}
			t = t.return;
		}
	}
	function mf(e, t, n) {
		var r = e.pingCache;
		if (r === null) {
			r = e.pingCache = new $u();
			var i = /* @__PURE__ */ new Set();
			r.set(t, i);
		} else i = r.get(t), i === void 0 && (i = /* @__PURE__ */ new Set(), r.set(t, i));
		i.has(n) || (rd = !0, i.add(n), e = hf.bind(null, e, t, n), t.then(e, e));
	}
	function hf(e, t, n) {
		var r = e.pingCache;
		r !== null && r.delete(t), e.pingedLanes |= e.suspendedLanes & n, e.warmLanes &= ~n, q === e && (Y & n) === n && (ad === 4 || ad === 3 && (Y & 62914560) === Y && 300 > Ue() - md ? K & 2 ? cd |= n : Vd(e, 0) : cd |= n, ud === Y && (ud = 0)), Ef(e);
	}
	function gf(e, t) {
		t === 0 && (t = dt()), e = Oi(e, t), e !== null && (pt(e, t), Ef(e));
	}
	function _f(e) {
		var t = e.memoizedState, n = 0;
		t !== null && (n = t.retryLane), gf(e, n);
	}
	function vf(e, t) {
		var n = 0;
		switch (e.tag) {
			case 31:
			case 13:
				var r = e.stateNode, i = e.memoizedState;
				i !== null && (n = i.retryLane);
				break;
			case 19:
				r = e.stateNode;
				break;
			case 22:
				r = e.stateNode._retryCache;
				break;
			default: throw Error(s(314));
		}
		r !== null && r.delete(t), gf(e, n);
	}
	function yf(e, t) {
		return ze(e, t);
	}
	var bf = null, xf = null, Sf = !1, Cf = !1, wf = !1, Tf = 0;
	function Ef(e) {
		e !== xf && e.next === null && (xf === null ? bf = xf = e : xf = xf.next = e), Cf = !0, Sf || (Sf = !0, Nf());
	}
	function Df(e, t) {
		if (!wf && Cf) {
			wf = !0;
			do
				for (var n = !1, r = bf; r !== null;) {
					if (!t) {
						if (e !== 0) {
							var i = r.pendingLanes;
							if (i === 0) var a = 0;
							else {
								var o = r.suspendedLanes, s = r.pingedLanes;
								a = (1 << 31 - et(42 | e) + 1) - 1, a &= i & ~(o & ~s), a = a & 0xc000095 ? a & 0xc000095 | 1 : a ? a | 2 : 0;
							}
							a !== 0 && (n = !0, Mf(r, a));
						} else a = Y, a = st(r, r === q ? a : 0, r.cancelPendingCommit !== null || r.timeoutHandle !== -1), !(a & 3) || ct(r, a) || (n = !0, Mf(r, a));
					}
					r = r.next;
				}
			while (n);
			wf = !1;
		}
	}
	function Of() {
		kf();
	}
	function kf() {
		Cf = Sf = !1;
		var e = 0;
		Tf !== 0 && hp() && (e = Tf);
		for (var t = Ue(), n = null, r = bf; r !== null;) {
			var i = r.next, a = Af(r, t);
			a === 0 ? (r.next = null, n === null ? bf = i : n.next = i, i === null && (xf = n)) : (n = r, (e !== 0 || a & 3) && (Cf = !0)), r = i;
		}
		yd !== 0 && yd !== 5 || Df(e, !1), Tf !== 0 && (Tf = 0);
	}
	function Af(e, t) {
		for (var n = e.suspendedLanes, r = e.pingedLanes, i = e.expirationTimes, a = e.pendingLanes & -62914561; 0 < a;) {
			var o = 31 - et(a), s = 1 << o, c = i[o];
			c === -1 ? ((s & n) === 0 || (s & r) !== 0) && (i[o] = ut(s, t)) : c <= t && (e.expiredLanes |= s), a &= ~s;
		}
		if (t = q, n = Y, n = st(e, e === t ? n : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r = e.callbackNode, n === 0 || e === t && (X === 2 || X === 9) || e.cancelPendingCommit !== null) return r !== null && r !== null && Be(r), e.callbackNode = null, e.callbackPriority = 0;
		if (!(n & 3) || ct(e, n)) {
			if (t = n & -n, t === e.callbackPriority) return t;
			switch (r !== null && Be(r), yt(n)) {
				case 2:
				case 8:
					n = Ge;
					break;
				case 32:
					n = Ke;
					break;
				case 268435456:
					n = Je;
					break;
				default: n = Ke;
			}
			return r = jf.bind(null, e), n = ze(n, r), e.callbackPriority = t, e.callbackNode = n, t;
		}
		return r !== null && r !== null && Be(r), e.callbackPriority = 2, e.callbackNode = null, 2;
	}
	function jf(e, t) {
		if (yd !== 0 && yd !== 5) return e.callbackNode = null, e.callbackPriority = 0, null;
		var n = e.callbackNode;
		if (df() && e.callbackNode !== n) return null;
		var r = Y;
		return r = st(e, e === q ? r : 0, e.cancelPendingCommit !== null || e.timeoutHandle !== -1), r === 0 ? null : (Fd(e, r, t), Af(e, Ue()), e.callbackNode != null && e.callbackNode === n ? jf.bind(null, e) : null);
	}
	function Mf(e, t) {
		if (df()) return null;
		Fd(e, t, !0);
	}
	function Nf() {
		bp(function() {
			K & 6 ? ze(I, Of) : kf();
		});
	}
	function Pf() {
		if (Tf === 0) {
			var e = za;
			e === 0 && (e = it, it <<= 1, !(it & 261888) && (it = 256)), Tf = e;
		}
		return Tf;
	}
	function Ff(e) {
		return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : vn(e);
	}
	function If(e, t, n, r, i) {
		if (t === "submit" && n && n.stateNode === i) {
			var a = Ff((i[wt] || null).action), o = r.submitter;
			o && (t = (t = o[wt] || null) ? Ff(t.formAction) : o.getAttribute("formAction"), t !== null && (a = t, o = null));
			var s = new Bn("action", "action", null, r, i);
			e.push({
				event: s,
				listeners: [{
					instance: null,
					listener: function() {
						if (r.defaultPrevented) {
							if (Tf !== 0) {
								var e = new FormData(i, o);
								tc(n, {
									pending: !0,
									data: e,
									method: i.method,
									action: a
								}, null, e);
							}
						} else typeof a == "function" && (s.preventDefault(), e = new FormData(i, o), tc(n, {
							pending: !0,
							data: e,
							method: i.method,
							action: a
						}, a, e));
					},
					currentTarget: i
				}]
			});
		}
	}
	for (var Lf = 0; Lf < hi.length; Lf++) {
		var Rf = hi[Lf];
		gi(Rf.toLowerCase(), "on" + (Rf[0].toUpperCase() + Rf.slice(1)));
	}
	gi(si, "onAnimationEnd"), gi(ci, "onAnimationIteration"), gi(li, "onAnimationStart"), gi("dblclick", "onDoubleClick"), gi("focusin", "onFocus"), gi("focusout", "onBlur"), gi(ui, "onTransitionRun"), gi(di, "onTransitionStart"), gi(fi, "onTransitionCancel"), gi(pi, "onTransitionEnd"), Ht("onMouseEnter", ["mouseout", "mouseover"]), Ht("onMouseLeave", ["mouseout", "mouseover"]), Ht("onPointerEnter", ["pointerout", "pointerover"]), Ht("onPointerLeave", ["pointerout", "pointerover"]), Vt("onChange", "change click focusin focusout input keydown keyup selectionchange".split(" ")), Vt("onSelect", "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(" ")), Vt("onBeforeInput", [
		"compositionend",
		"keypress",
		"textInput",
		"paste"
	]), Vt("onCompositionEnd", "compositionend focusout keydown keypress keyup mousedown".split(" ")), Vt("onCompositionStart", "compositionstart focusout keydown keypress keyup mousedown".split(" ")), Vt("onCompositionUpdate", "compositionupdate focusout keydown keypress keyup mousedown".split(" "));
	var zf = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), Bf = new Set("beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(zf));
	function Vf(e, t) {
		t = !!(t & 4);
		for (var n = 0; n < e.length; n++) {
			var r = e[n], i = r.event;
			r = r.listeners;
			e: {
				var a = void 0;
				if (t) for (var o = r.length - 1; 0 <= o; o--) {
					var s = r[o], c = s.instance, l = s.currentTarget;
					if (s = s.listener, c !== a && i.isPropagationStopped()) break e;
					a = s, i.currentTarget = l;
					try {
						a(i);
					} catch (e) {
						xi(e);
					}
					i.currentTarget = null, a = c;
				}
				else for (o = 0; o < r.length; o++) {
					if (s = r[o], c = s.instance, l = s.currentTarget, s = s.listener, c !== a && i.isPropagationStopped()) break e;
					a = s, i.currentTarget = l;
					try {
						a(i);
					} catch (e) {
						xi(e);
					}
					i.currentTarget = null, a = c;
				}
			}
		}
	}
	function Q(e, t) {
		var n = t[Et];
		n === void 0 && (n = t[Et] = /* @__PURE__ */ new Set());
		var r = e + "__bubble";
		n.has(r) || (Gf(t, e, 2, !1), n.add(r));
	}
	function Hf(e, t, n) {
		var r = 0;
		t && (r |= 4), Gf(n, e, r, t);
	}
	var Uf = "_reactListening" + Math.random().toString(36).slice(2);
	function Wf(e) {
		if (!e[Uf]) {
			e[Uf] = !0, zt.forEach(function(t) {
				t !== "selectionchange" && (Bf.has(t) || Hf(t, !1, e), Hf(t, !0, e));
			});
			var t = e.nodeType === 9 ? e : e.ownerDocument;
			t === null || t[Uf] || (t[Uf] = !0, Hf("selectionchange", !1, t));
		}
	}
	function Gf(e, t, n, r) {
		switch (Ch(t)) {
			case 2:
				var i = _h;
				break;
			case 8:
				i = vh;
				break;
			default: i = yh;
		}
		n = i.bind(null, t, n, e), i = void 0, !kn || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (i = !0), r ? i === void 0 ? e.addEventListener(t, n, !0) : e.addEventListener(t, n, {
			capture: !0,
			passive: i
		}) : i === void 0 ? e.addEventListener(t, n, !1) : e.addEventListener(t, n, { passive: i });
	}
	function Kf(e, t, n, r, i) {
		var a = r;
		if (!(t & 1) && !(t & 2) && r !== null) e: for (;;) {
			if (r === null) return;
			var o = r.tag;
			if (o === 3 || o === 4) {
				var s = r.stateNode.containerInfo;
				if (s === i) break;
				if (o === 4) for (o = r.return; o !== null;) {
					var c = o.tag;
					if ((c === 3 || c === 4) && o.stateNode.containerInfo === i) return;
					o = o.return;
				}
				for (; s !== null;) {
					if (o = Nt(s), o === null) return;
					if (c = o.tag, c === 5 || c === 6 || c === 26 || c === 27) {
						r = a = o;
						continue e;
					}
					s = s.parentNode;
				}
			}
			r = r.return;
		}
		En(function() {
			var r = a, i = xn(n), o = [];
			e: {
				var s = mi.get(e);
				if (s !== void 0) {
					var c = Bn, u = e;
					switch (e) {
						case "keypress": if (Fn(n) === 0) break e;
						case "keydown":
						case "keyup":
							c = ir;
							break;
						case "focusin":
							u = "focus", c = Yn;
							break;
						case "focusout":
							u = "blur", c = Yn;
							break;
						case "beforeblur":
						case "afterblur":
							c = Yn;
							break;
						case "click": if (n.button === 2) break e;
						case "auxclick":
						case "dblclick":
						case "mousedown":
						case "mousemove":
						case "mouseup":
						case "mouseout":
						case "mouseover":
						case "contextmenu":
							c = qn;
							break;
						case "drag":
						case "dragend":
						case "dragenter":
						case "dragexit":
						case "dragleave":
						case "dragover":
						case "dragstart":
						case "drop":
							c = Jn;
							break;
						case "touchcancel":
						case "touchend":
						case "touchmove":
						case "touchstart":
							c = sr;
							break;
						case si:
						case ci:
						case li:
							c = Xn;
							break;
						case pi:
							c = cr;
							break;
						case "scroll":
						case "scrollend":
							c = Hn;
							break;
						case "wheel":
							c = lr;
							break;
						case "copy":
						case "cut":
						case "paste":
							c = Zn;
							break;
						case "gotpointercapture":
						case "lostpointercapture":
						case "pointercancel":
						case "pointerdown":
						case "pointermove":
						case "pointerout":
						case "pointerover":
						case "pointerup":
							c = ar;
							break;
						case "submit":
							c = or;
							break;
						case "toggle":
						case "beforetoggle": c = ur;
					}
					var d = !!(t & 4), f = !d && (e === "scroll" || e === "scrollend"), p = d ? s === null ? null : s + "Capture" : s;
					d = [];
					for (var m = r, h; m !== null;) {
						var g = m;
						if (h = g.stateNode, g = g.tag, g !== 5 && g !== 26 && g !== 27 || h === null || p === null || (g = Dn(m, p), g != null && d.push(qf(m, g, h))), f) break;
						m = m.return;
					}
					0 < d.length && (s = new c(s, u, null, n, i), o.push({
						event: s,
						listeners: d
					}));
				}
			}
			if (!(t & 7)) {
				e: {
					if (c = e === "mouseover" || e === "pointerover", s = e === "mouseout" || e === "pointerout", c && n !== bn && (u = n.relatedTarget || n.fromElement) && (Nt(u) || u[Tt])) break e;
					(s || c) && (u = i.window === i ? i : (c = i.ownerDocument) ? c.defaultView || c.parentWindow : window, s ? (c = n.relatedTarget || n.toElement, s = r, c = c ? Nt(c) : null, c !== null && (f = l(c), d = c.tag, c !== f || d !== 5 && d !== 27 && d !== 6) && (c = null)) : (s = null, c = r), s !== c && (d = qn, g = "onMouseLeave", p = "onMouseEnter", m = "mouse", (e === "pointerout" || e === "pointerover") && (d = ar, g = "onPointerLeave", p = "onPointerEnter", m = "pointer"), f = s == null ? u : Ft(s), h = c == null ? u : Ft(c), u = new d(g, m + "leave", s, n, i), u.target = f, u.relatedTarget = h, g = null, Nt(i) === r && (d = new d(p, m + "enter", c, n, i), d.target = h, d.relatedTarget = f, g = d), f = g, d = s && c ? E(s, c, Yf) : null, s !== null && Xf(o, u, s, d, !1), c !== null && f !== null && Xf(o, f, c, d, !0)));
				}
				e: {
					if (s = r ? Ft(r) : window, c = s.nodeName && s.nodeName.toLowerCase(), c === "select" || c === "input" && s.type === "file") var _ = Ar;
					else if (wr(s)) {
						if (jr) _ = Br;
						else {
							_ = Rr;
							var v = Lr;
						}
					} else c = s.nodeName, !c || c.toLowerCase() !== "input" || s.type !== "checkbox" && s.type !== "radio" ? r && hn(r.elementType) && (_ = Ar) : _ = zr;
					if (_ &&= _(e, r)) {
						Tr(o, _, n, i);
						break e;
					}
					v && v(e, s, r);
				}
				switch (v = r ? Ft(r) : window, e) {
					case "focusin":
						(wr(v) || v.contentEditable === "true") && (Zr = v, Qr = r, $r = null);
						break;
					case "focusout":
						$r = Qr = Zr = null;
						break;
					case "mousedown":
						ei = !0;
						break;
					case "contextmenu":
					case "mouseup":
					case "dragend":
						ei = !1, ti(o, n, i);
						break;
					case "selectionchange": if (Xr) break;
					case "keydown":
					case "keyup": ti(o, n, i);
				}
				var y;
				if (fr) e: {
					switch (e) {
						case "compositionstart":
							var b = "onCompositionStart";
							break e;
						case "compositionend":
							b = "onCompositionEnd";
							break e;
						case "compositionupdate":
							b = "onCompositionUpdate";
							break e;
					}
					b = void 0;
				}
				else br ? vr(e, n) && (b = "onCompositionEnd") : e === "keydown" && n.keyCode === 229 && (b = "onCompositionStart");
				b && (hr && n.locale !== "ko" && (br || b !== "onCompositionStart" ? b === "onCompositionEnd" && br && (y = Pn()) : (jn = i, Mn = "value" in jn ? jn.value : jn.textContent, br = !0)), v = Jf(r, b), 0 < v.length && (b = new Qn(b, e, null, n, i), o.push({
					event: b,
					listeners: v
				}), y ? b.data = y : (y = yr(n), y !== null && (b.data = y)))), (y = mr ? xr(e, n) : Sr(e, n)) && (b = Jf(r, "onBeforeInput"), 0 < b.length && (v = new Qn("onBeforeInput", "beforeinput", null, n, i), o.push({
					event: v,
					listeners: b
				}), v.data = y)), If(o, e, r, n, i);
			}
			Vf(o, t);
		});
	}
	function qf(e, t, n) {
		return {
			instance: e,
			listener: t,
			currentTarget: n
		};
	}
	function Jf(e, t) {
		for (var n = t + "Capture", r = []; e !== null;) {
			var i = e, a = i.stateNode;
			if (i = i.tag, i !== 5 && i !== 26 && i !== 27 || a === null || (i = Dn(e, n), i != null && r.unshift(qf(e, i, a)), i = Dn(e, t), i != null && r.push(qf(e, i, a))), e.tag === 3) return r;
			e = e.return;
		}
		return [];
	}
	function Yf(e) {
		if (e === null) return null;
		do
			e = e.return;
		while (e && e.tag !== 5 && e.tag !== 27);
		return e || null;
	}
	function Xf(e, t, n, r, i) {
		for (var a = t._reactName, o = []; n !== null && n !== r;) {
			var s = n, c = s.alternate, l = s.stateNode;
			if (s = s.tag, c !== null && c === r) break;
			s !== 5 && s !== 26 && s !== 27 || l === null || (c = l, i ? (l = Dn(n, a), l != null && o.unshift(qf(n, l, c))) : i || (l = Dn(n, a), l != null && o.push(qf(n, l, c)))), n = n.return;
		}
		o.length !== 0 && e.push({
			event: t,
			listeners: o
		});
	}
	var Zf = /\r\n?/g, Qf = /\u0000|\uFFFD/g;
	function $f(e) {
		return (typeof e == "string" ? e : "" + e).replace(Zf, "\n").replace(Qf, "");
	}
	function ep(e, t) {
		return t = $f(t), $f(e) === t;
	}
	function $(e, t, n, r, i, a) {
		switch (n) {
			case "children":
				if (typeof r == "string") t === "body" || t === "textarea" && r === "" || dn(e, r);
				else if (typeof r == "number" || typeof r == "bigint") t !== "body" && dn(e, "" + r);
				else return;
				break;
			case "className":
				Yt(e, "class", r);
				break;
			case "tabIndex":
				Yt(e, "tabindex", r);
				break;
			case "dir":
			case "role":
			case "viewBox":
			case "width":
			case "height":
				Yt(e, n, r);
				break;
			case "style":
				mn(e, r, a);
				return;
			case "data": if (t !== "object") {
				Yt(e, "data", r);
				break;
			}
			case "src":
			case "href":
				if (r === "" && (t !== "a" || n !== "href") || r == null || typeof r == "function" || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = vn(r), e.setAttribute(n, r);
				break;
			case "action":
			case "formAction":
				if (typeof r == "function") {
					e.setAttribute(n, "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')");
					break;
				}
				if (typeof a == "function" && (n === "formAction" ? (t !== "input" && $(e, t, "name", i.name, i, null), $(e, t, "formEncType", i.formEncType, i, null), $(e, t, "formMethod", i.formMethod, i, null), $(e, t, "formTarget", i.formTarget, i, null)) : ($(e, t, "encType", i.encType, i, null), $(e, t, "method", i.method, i, null), $(e, t, "target", i.target, i, null))), r == null || typeof r == "symbol" || typeof r == "boolean") {
					e.removeAttribute(n);
					break;
				}
				r = vn(r), e.setAttribute(n, r);
				break;
			case "onClick":
				r != null && (e.onclick = yn);
				return;
			case "onScroll":
				r != null && Q("scroll", e);
				return;
			case "onScrollEnd":
				r != null && Q("scrollend", e);
				return;
			case "dangerouslySetInnerHTML":
				if (r != null) {
					if (typeof r != "object" || !("__html" in r)) throw Error(s(61));
					if (n = r.__html, n != null) {
						if (i.children != null) throw Error(s(60));
						a?.__html !== n && (e.innerHTML = n);
					}
				}
				break;
			case "multiple":
				e.multiple = r && typeof r != "function" && typeof r != "symbol";
				break;
			case "muted":
				e.muted = r && typeof r != "function" && typeof r != "symbol";
				break;
			case "suppressContentEditableWarning":
			case "suppressHydrationWarning":
			case "defaultValue":
			case "defaultChecked":
			case "innerHTML":
			case "ref":
			case "autoFocus": break;
			case "xlinkHref":
				if (r == null || typeof r == "function" || typeof r == "boolean" || typeof r == "symbol") {
					e.removeAttribute("xlink:href");
					break;
				}
				n = vn(r), e.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", n);
				break;
			case "contentEditable":
			case "spellCheck":
			case "draggable":
			case "value":
			case "autoReverse":
			case "externalResourcesRequired":
			case "focusable":
			case "preserveAlpha":
				r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "inert":
			case "allowFullScreen":
			case "async":
			case "autoPlay":
			case "controls":
			case "credentialless":
			case "default":
			case "defer":
			case "disabled":
			case "disablePictureInPicture":
			case "disableRemotePlayback":
			case "formNoValidate":
			case "hidden":
			case "loop":
			case "noModule":
			case "noValidate":
			case "open":
			case "playsInline":
			case "readOnly":
			case "required":
			case "reversed":
			case "scoped":
			case "seamless":
			case "itemScope":
				r && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, "") : e.removeAttribute(n);
				break;
			case "capture":
			case "download":
				!0 === r ? e.setAttribute(n, "") : !1 !== r && r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "cols":
			case "rows":
			case "size":
			case "span":
				r != null && typeof r != "function" && typeof r != "symbol" && !isNaN(r) && 1 <= r ? e.setAttribute(n, r) : e.removeAttribute(n);
				break;
			case "rowSpan":
			case "start":
				r == null || typeof r == "function" || typeof r == "symbol" || isNaN(r) ? e.removeAttribute(n) : e.setAttribute(n, r);
				break;
			case "popover":
				Q("beforetoggle", e), Q("toggle", e), Jt(e, "popover", r);
				break;
			case "xlinkActuate":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:actuate", r);
				break;
			case "xlinkArcrole":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:arcrole", r);
				break;
			case "xlinkRole":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:role", r);
				break;
			case "xlinkShow":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:show", r);
				break;
			case "xlinkTitle":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:title", r);
				break;
			case "xlinkType":
				Xt(e, "http://www.w3.org/1999/xlink", "xlink:type", r);
				break;
			case "xmlBase":
				Xt(e, "http://www.w3.org/XML/1998/namespace", "xml:base", r);
				break;
			case "xmlLang":
				Xt(e, "http://www.w3.org/XML/1998/namespace", "xml:lang", r);
				break;
			case "xmlSpace":
				Xt(e, "http://www.w3.org/XML/1998/namespace", "xml:space", r);
				break;
			case "is":
				Jt(e, "is", r);
				break;
			case "innerText":
			case "textContent": return;
			default: if (!(2 < n.length) || n[0] !== "o" && n[0] !== "O" || n[1] !== "n" && n[1] !== "N") n = gn.get(n) || n, Jt(e, n, r);
			else return;
		}
		R = !0;
	}
	function tp(e, t, n, r, i, a) {
		switch (n) {
			case "style":
				mn(e, r, a);
				return;
			case "dangerouslySetInnerHTML":
				if (r != null) {
					if (typeof r != "object" || !("__html" in r)) throw Error(s(61));
					if (n = r.__html, n != null) {
						if (i.children != null) throw Error(s(60));
						a?.__html !== n && (e.innerHTML = n);
					}
				}
				break;
			case "children":
				if (typeof r == "string") dn(e, r);
				else if (typeof r == "number" || typeof r == "bigint") dn(e, "" + r);
				else return;
				break;
			case "onScroll":
				r != null && Q("scroll", e);
				return;
			case "onScrollEnd":
				r != null && Q("scrollend", e);
				return;
			case "onClick":
				r != null && (e.onclick = yn);
				return;
			case "suppressContentEditableWarning":
			case "suppressHydrationWarning":
			case "innerHTML":
			case "ref":
			case "innerText":
			case "textContent": return;
			default:
				if (!Bt.hasOwnProperty(n)) e: {
					if (n[0] === "o" && n[1] === "n" && (i = n.endsWith("Capture"), a = n.slice(2, i ? n.length - 7 : void 0), t = e[wt] || null, t = t == null ? null : t[n], typeof t == "function" && e.removeEventListener(a, t, i), typeof r == "function")) {
						typeof t != "function" && t !== null && (n in e ? e[n] = null : e.hasAttribute(n) && e.removeAttribute(n)), e.addEventListener(a, r, i);
						break e;
					}
					R = !0, n in e ? e[n] = r : !0 === r ? e.setAttribute(n, "") : Jt(e, n, r);
				}
				return;
		}
		R = !0;
	}
	function np(e, t, n) {
		switch (t) {
			case "div":
			case "span":
			case "svg":
			case "path":
			case "a":
			case "g":
			case "p":
			case "li": break;
			case "img":
				Q("error", e), Q("load", e);
				var r = !1, i = !1, a;
				for (a in n) if (n.hasOwnProperty(a)) {
					var o = n[a];
					if (o != null) switch (a) {
						case "src":
							r = !0;
							break;
						case "srcSet":
							i = !0;
							break;
						case "children":
						case "dangerouslySetInnerHTML": throw Error(s(137, t));
						default: $(e, t, a, o, n, null);
					}
				}
				i && $(e, t, "srcSet", n.srcSet, n, null), r && $(e, t, "src", n.src, n, null);
				return;
			case "input":
				Q("invalid", e);
				var c = a = o = i = null, l = null, u = null;
				for (r in n) if (n.hasOwnProperty(r)) {
					var d = n[r];
					if (d != null) switch (r) {
						case "name":
							i = d;
							break;
						case "type":
							o = d;
							break;
						case "checked":
							l = d;
							break;
						case "defaultChecked":
							u = d;
							break;
						case "value":
							a = d;
							break;
						case "defaultValue":
							c = d;
							break;
						case "children":
						case "dangerouslySetInnerHTML":
							if (d != null) throw Error(s(137, t));
							break;
						default: $(e, t, r, d, n, null);
					}
				}
				on(e, a, c, l, u, o, i, !1);
				return;
			case "select":
				for (i in Q("invalid", e), r = o = a = null, n) if (n.hasOwnProperty(i) && (c = n[i], c != null)) switch (i) {
					case "value":
						a = c;
						break;
					case "defaultValue":
						o = c;
						break;
					case "multiple": r = c;
					default: $(e, t, i, c, n, null);
				}
				t = a, n = o, e.multiple = !!r, t == null ? n != null && cn(e, !!r, n, !0) : cn(e, !!r, t, !1);
				return;
			case "textarea":
				for (o in Q("invalid", e), a = i = r = null, n) if (n.hasOwnProperty(o) && (c = n[o], c != null)) switch (o) {
					case "value":
						r = c;
						break;
					case "defaultValue":
						i = c;
						break;
					case "children":
						a = c;
						break;
					case "dangerouslySetInnerHTML":
						if (c != null) throw Error(s(91));
						break;
					default: $(e, t, o, c, n, null);
				}
				un(e, r, i, a);
				return;
			case "option":
				for (l in n) n.hasOwnProperty(l) && (r = n[l], r != null) && (l === "selected" ? e.selected = r && typeof r != "function" && typeof r != "symbol" : $(e, t, l, r, n, null));
				return;
			case "dialog":
				Q("beforetoggle", e), Q("toggle", e), Q("cancel", e), Q("close", e);
				break;
			case "iframe":
			case "object":
				Q("load", e);
				break;
			case "video":
			case "audio":
				for (r = 0; r < zf.length; r++) Q(zf[r], e);
				break;
			case "image":
				Q("error", e), Q("load", e);
				break;
			case "details":
				Q("toggle", e);
				break;
			case "embed":
			case "source":
			case "link": Q("error", e), Q("load", e);
			case "area":
			case "base":
			case "br":
			case "col":
			case "hr":
			case "keygen":
			case "meta":
			case "param":
			case "track":
			case "wbr":
			case "menuitem":
				for (u in n) if (n.hasOwnProperty(u) && (r = n[u], r != null)) switch (u) {
					case "children":
					case "dangerouslySetInnerHTML": throw Error(s(137, t));
					default: $(e, t, u, r, n, null);
				}
				return;
			default: if (hn(t)) {
				for (d in n) n.hasOwnProperty(d) && (r = n[d], r !== void 0 && tp(e, t, d, r, n, void 0));
				return;
			}
		}
		for (c in n) n.hasOwnProperty(c) && (r = n[c], r != null && $(e, t, c, r, n, null));
	}
	var rp = {};
	function ip(e, t, n, r) {
		switch (t) {
			case "div":
			case "span":
			case "svg":
			case "path":
			case "a":
			case "g":
			case "p":
			case "li": break;
			case "input":
				var i = null, a = null, o = null, c = null, l = null, u = null, d = null;
				for (m in n) {
					var f = n[m];
					if (n.hasOwnProperty(m) && f != null) switch (m) {
						case "checked":
						case "value": break;
						case "defaultValue": l = f;
						default: r.hasOwnProperty(m) || $(e, t, m, null, r, f);
					}
				}
				for (var p in r) {
					var m = r[p];
					if (f = n[p], r.hasOwnProperty(p) && (m != null || f != null)) switch (p) {
						case "type":
							m !== f && (R = !0), a = m;
							break;
						case "name":
							m !== f && (R = !0), i = m;
							break;
						case "checked":
							m !== f && (R = !0), u = m;
							break;
						case "defaultChecked":
							m !== f && (R = !0), d = m;
							break;
						case "value":
							m !== f && (R = !0), o = m;
							break;
						case "defaultValue":
							m !== f && (R = !0), c = m;
							break;
						case "children":
						case "dangerouslySetInnerHTML":
							if (m != null) throw Error(s(137, t));
							break;
						default: m !== f && $(e, t, p, m, r, f);
					}
				}
				an(e, o, c, l, u, d, a, i);
				return;
			case "select":
				for (a in m = o = c = p = null, n) if (l = n[a], n.hasOwnProperty(a) && l != null) switch (a) {
					case "value": break;
					case "multiple": m = l;
					default: r.hasOwnProperty(a) || $(e, t, a, null, r, l);
				}
				for (i in r) if (a = r[i], l = n[i], r.hasOwnProperty(i) && (a != null || l != null)) switch (i) {
					case "value":
						a !== l && (R = !0), p = a;
						break;
					case "defaultValue":
						a !== l && (R = !0), c = a;
						break;
					case "multiple": a !== l && (R = !0), o = a;
					default: a !== l && $(e, t, i, a, r, l);
				}
				t = c, n = o, r = m, p == null ? !!r != !!n && (t == null ? cn(e, !!n, n ? [] : "", !1) : cn(e, !!n, t, !0)) : cn(e, !!n, p, !1);
				return;
			case "textarea":
				for (c in m = p = null, n) if (i = n[c], n.hasOwnProperty(c) && i != null && !r.hasOwnProperty(c)) switch (c) {
					case "value":
					case "children": break;
					default: $(e, t, c, null, r, i);
				}
				for (o in r) if (i = r[o], a = n[o], r.hasOwnProperty(o) && (i != null || a != null)) switch (o) {
					case "value":
						i !== a && (R = !0), p = i;
						break;
					case "defaultValue":
						i !== a && (R = !0), m = i;
						break;
					case "children": break;
					case "dangerouslySetInnerHTML":
						if (i != null) throw Error(s(91));
						break;
					default: i !== a && $(e, t, o, i, r, a);
				}
				ln(e, p, m);
				return;
			case "option":
				for (var h in n) p = n[h], n.hasOwnProperty(h) && p != null && !r.hasOwnProperty(h) && (h === "selected" ? e.selected = !1 : $(e, t, h, null, r, p));
				for (l in r) p = r[l], m = n[l], r.hasOwnProperty(l) && p !== m && (p != null || m != null) && (l === "selected" ? (p !== m && (R = !0), e.selected = p && typeof p != "function" && typeof p != "symbol") : $(e, t, l, p, r, m));
				return;
			case "img":
			case "link":
			case "area":
			case "base":
			case "br":
			case "col":
			case "embed":
			case "hr":
			case "keygen":
			case "meta":
			case "param":
			case "source":
			case "track":
			case "wbr":
			case "menuitem":
				for (var g in n) p = n[g], n.hasOwnProperty(g) && p != null && !r.hasOwnProperty(g) && $(e, t, g, null, r, p);
				for (u in r) if (p = r[u], m = n[u], r.hasOwnProperty(u) && p !== m && (p != null || m != null)) switch (u) {
					case "children":
					case "dangerouslySetInnerHTML":
						if (p != null) throw Error(s(137, t));
						break;
					default: $(e, t, u, p, r, m);
				}
				return;
			default: if (hn(t)) {
				for (var _ in n) p = n[_], n.hasOwnProperty(_) && p !== void 0 && !r.hasOwnProperty(_) && tp(e, t, _, void 0, r, p);
				for (d in r) p = r[d], m = n[d], !r.hasOwnProperty(d) || p === m || p === void 0 && m === void 0 || tp(e, t, d, p, r, m);
				return;
			}
		}
		for (var v in n) p = n[v], n.hasOwnProperty(v) && p != null && !r.hasOwnProperty(v) && $(e, t, v, null, r, p);
		for (f in r) p = r[f], m = n[f], !r.hasOwnProperty(f) || p === m || p == null && m == null || $(e, t, f, p, r, m);
	}
	function ap(e) {
		switch (e) {
			case "css":
			case "script":
			case "font":
			case "img":
			case "image":
			case "input":
			case "link": return !0;
			default: return !1;
		}
	}
	function op() {
		if (typeof performance.getEntriesByType == "function") {
			for (var e = 0, t = 0, n = performance.getEntriesByType("resource"), r = 0; r < n.length; r++) {
				var i = n[r], a = i.transferSize, o = i.initiatorType, s = i.duration;
				if (a && s && ap(o)) {
					for (o = 0, s = i.responseEnd, r += 1; r < n.length; r++) {
						var c = n[r], l = c.startTime;
						if (l > s) break;
						var u = c.transferSize, d = c.initiatorType;
						u && ap(d) && (c = c.responseEnd, o += u * (c < s ? 1 : (s - l) / (c - l)));
					}
					if (--r, t += 8 * (a + o) / (i.duration / 1e3), e++, 10 < e) break;
				}
			}
			if (0 < e) return t / e / 1e6;
		}
		return navigator.connection && (e = navigator.connection.downlink, typeof e == "number") ? e : 5;
	}
	var sp = null, cp = null;
	function lp(e) {
		return e.nodeType === 9 ? e : e.ownerDocument;
	}
	function up(e) {
		switch (e) {
			case "http://www.w3.org/2000/svg": return 1;
			case "http://www.w3.org/1998/Math/MathML": return 2;
			default: return 0;
		}
	}
	function dp(e, t) {
		if (e === 0) switch (t) {
			case "svg": return 1;
			case "math": return 2;
			default: return 0;
		}
		return e === 1 && t === "foreignObject" ? 0 : e;
	}
	function fp(e, t, n, r) {
		return n = lp(n).createElement(e), n[Ct] = r, n[wt] = t, np(n, e, t), Lt(n), n;
	}
	function pp(e, t) {
		return e === "textarea" || e === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.children == "bigint" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
	}
	var mp = null;
	function hp() {
		var e = window.event;
		return e && e.type === "popstate" ? e !== mp && (mp = e, !0) : (mp = null, !1);
	}
	var gp = typeof setTimeout == "function" ? setTimeout : void 0, _p = typeof clearTimeout == "function" ? clearTimeout : void 0, vp = typeof Promise == "function" ? Promise : void 0, yp = typeof requestAnimationFrame == "function" ? requestAnimationFrame : gp, bp = typeof queueMicrotask == "function" ? queueMicrotask : vp === void 0 ? gp : function(e) {
		return vp.resolve(null).then(e).catch(xp);
	};
	function xp(e) {
		setTimeout(function() {
			throw e;
		});
	}
	function Sp(e) {
		return e === "head";
	}
	function Cp(e, t) {
		var n = t, r = 0;
		do {
			var i = n.nextSibling;
			if (e.removeChild(n), i && i.nodeType === 8) {
				if (n = i.data, n === "/$" || n === "/&") {
					if (r === 0) {
						e.removeChild(i), Hh(t);
						return;
					}
					r--;
				} else if (n === "$" || n === "$?" || n === "$~" || n === "$!" || n === "&") r++;
				else if (n === "html") _m(e.ownerDocument.documentElement);
				else if (n === "head") {
					n = e.ownerDocument.head, _m(n);
					for (var a = n.firstChild; a;) {
						var o = a.nextSibling, s = a.nodeName;
						a[At] || s === "SCRIPT" || s === "STYLE" || s === "LINK" && a.rel.toLowerCase() === "stylesheet" || n.removeChild(a), a = o;
					}
				} else n === "body" && _m(e.ownerDocument.body);
			}
			n = i;
		} while (n);
		Hh(t);
	}
	function wp(e, t) {
		var n = e;
		e = 0;
		do {
			var r = n.nextSibling;
			if (n.nodeType === 1 ? t ? (n._stashedDisplay = n.style.display, n.style.display = "none") : (n.style.display = n._stashedDisplay || "", n.getAttribute("style") === "" && n.removeAttribute("style")) : n.nodeType === 3 && (t ? (n._stashedText = n.nodeValue, n.nodeValue = "") : n.nodeValue = n._stashedText || ""), r && r.nodeType === 8) {
				if (n = r.data, n === "/$") {
					if (e === 0) break;
					e--;
				} else n !== "$" && n !== "$?" && n !== "$~" && n !== "$!" || e++;
			}
			n = r;
		} while (n);
	}
	function Tp(e, t, n) {
		if (t = CSS.escape(t) === t ? t : "r-" + btoa(t).replace(/=/g, ""), e.style.viewTransitionName = t, n != null && (e.style.viewTransitionClass = n), n = getComputedStyle(e), n.display === "inline") {
			if (t = e.getClientRects(), t.length === 1) var r = 1;
			else for (var i = r = 0; i < t.length; i++) {
				var a = t[i];
				0 < a.width && 0 < a.height && r++;
			}
			r === 1 && (e = e.style, e.display = t.length === 1 ? "inline-block" : "block", e.marginTop = "-" + n.paddingTop, e.marginBottom = "-" + n.paddingBottom);
		}
	}
	function Ep(e, t) {
		e = e.style, t = t.style;
		var n = t == null ? null : t.hasOwnProperty("viewTransitionName") ? t.viewTransitionName : t.hasOwnProperty("view-transition-name") ? t["view-transition-name"] : null;
		e.viewTransitionName = n == null || typeof n == "boolean" ? "" : ("" + n).trim(), n = t == null ? null : t.hasOwnProperty("viewTransitionClass") ? t.viewTransitionClass : t.hasOwnProperty("view-transition-class") ? t["view-transition-class"] : null, e.viewTransitionClass = n == null || typeof n == "boolean" ? "" : ("" + n).trim(), e.display === "inline-block" && (t == null ? e.display = e.margin = "" : (n = t.display, e.display = n == null || typeof n == "boolean" ? "" : n, n = t.margin, n == null ? (n = t.hasOwnProperty("marginTop") ? t.marginTop : t["margin-top"], e.marginTop = n == null || typeof n == "boolean" ? "" : n, t = t.hasOwnProperty("marginBottom") ? t.marginBottom : t["margin-bottom"], e.marginBottom = t == null || typeof t == "boolean" ? "" : t) : e.margin = n));
	}
	function Dp(e, t, n) {
		return n = n.ownerDocument.defaultView, {
			rect: e,
			abs: t.position === "absolute" || t.position === "fixed",
			clip: t.clipPath !== "none" || t.overflow !== "visible" || t.filter !== "none" || t.mask !== "none" || t.mask !== "none" || t.borderRadius !== "0px",
			view: 0 <= e.bottom && 0 <= e.right && e.top <= n.innerHeight && e.left <= n.innerWidth
		};
	}
	function Op(e) {
		return Dp(e.getBoundingClientRect(), getComputedStyle(e), e);
	}
	function kp(e) {
		var t = e.getBoundingClientRect();
		t = new DOMRect(t.x + 2e4, t.y + 2e4, t.width, t.height);
		var n = getComputedStyle(e);
		return Dp(t, n, e);
	}
	function Ap(e) {
		return e.documentElement.clientHeight;
	}
	function jp(e) {
		this.addEventListener("load", e), this.addEventListener("error", e);
	}
	function Mp(e, t, n, r, i, a, o, s, c) {
		var l = t.nodeType === 9 ? t : t.ownerDocument;
		try {
			var u = l.startViewTransition({
				update: function() {
					var t = l.defaultView, n = t.navigation && t.navigation.transition, o = l.fonts.status;
					r();
					var s = [];
					if (o === "loaded" && (Ap(l), l.fonts.status === "loading" && s.push(l.fonts.ready)), o = s.length, e !== null) for (var c = e.suspenseyImages, u = 0, d = 0; d < c.length; d++) {
						var f = c[d];
						if (!f.complete) {
							var p = f.getBoundingClientRect();
							if (0 < p.bottom && 0 < p.right && p.top < t.innerHeight && p.left < t.innerWidth) {
								if (u += Xm(f), u > $m) {
									s.length = o;
									break;
								}
								f = new Promise(jp.bind(f)), s.push(f);
							}
						}
					}
					if (0 < s.length) return t = Promise.race([Promise.all(s), new Promise(function(e) {
						return setTimeout(e, 500);
					})]).then(i, i), (n ? Promise.allSettled([n.finished, t]) : t).then(a, a);
					if (i(), n) return n.finished.then(a, a);
					a();
				},
				types: n
			});
			l.__reactViewTransition = u;
			var d = [];
			return u.ready.then(function() {
				for (var e = l.documentElement.getAnimations({ subtree: !0 }), t = 0; t < e.length; t++) {
					var n = e[t], r = n.effect, i = r.pseudoElement;
					if (i != null && i.startsWith("::view-transition")) {
						d.push(n), n = r.getKeyframes();
						for (var a = i = void 0, s = !0, c = 0; c < n.length; c++) {
							var u = n[c], f = u.width;
							if (i === void 0) i = f;
							else if (i !== f) {
								s = !1;
								break;
							}
							if (f = u.height, a === void 0) a = f;
							else if (a !== f) {
								s = !1;
								break;
							}
							delete u.width, delete u.height, u.transform === "none" && delete u.transform;
						}
						s && i !== void 0 && a !== void 0 && (r.setKeyframes(n), s = getComputedStyle(r.target, r.pseudoElement), s.width !== i || s.height !== a) && (s = n[0], s.width = i, s.height = a, s = n[n.length - 1], s.width = i, s.height = a, r.setKeyframes(n));
					}
				}
				o();
			}, function(e) {
				l.__reactViewTransition === u && (l.__reactViewTransition = null);
				try {
					if (typeof e == "object" && e) switch (e.name) {
						case "InvalidStateError": (e.message === "View transition was skipped because document visibility state is hidden." || e.message === "Skipping view transition because document visibility state has become hidden." || e.message === "Skipping view transition because viewport size changed." || e.message === "Transition was aborted because of invalid state") && (e = null);
					}
					e !== null && c(e);
				} finally {
					r(), i(), o();
				}
			}), u.finished.finally(function() {
				for (var e = 0; e < d.length; e++) d[e].cancel();
				l.__reactViewTransition === u && (l.__reactViewTransition = null), s();
			}), u;
		} catch {
			return r(), i(), o(), null;
		}
	}
	function Np(e, t) {
		this._scope = document.documentElement, this._selector = "::view-transition-" + e + "(" + t + ")";
	}
	Np.prototype.animate = function(e, t) {
		return t = typeof t == "number" ? { duration: t } : D({}, t), t.pseudoElement = this._selector, this._scope.animate(e, t);
	}, Np.prototype.getAnimations = function() {
		for (var e = this._scope, t = this._selector, n = e.getAnimations({ subtree: !0 }), r = [], i = 0; i < n.length; i++) {
			var a = n[i].effect;
			a !== null && a.target === e && a.pseudoElement === t && r.push(n[i]);
		}
		return r;
	}, Np.prototype.getComputedStyle = function() {
		return getComputedStyle(this._scope, this._selector);
	};
	function Pp(e) {
		return {
			name: e,
			group: new Np("group", e),
			imagePair: new Np("image-pair", e),
			old: new Np("old", e),
			new: new Np("new", e)
		};
	}
	function Fp(e) {
		this._fragmentFiber = e, this._observers = this._eventListeners = null;
	}
	Fp.prototype.addEventListener = function(e, t, n) {
		var r = null, i = null;
		if (!(n != null && typeof n != "boolean" && (r = n.signal || null, r !== null && r.aborted))) {
			this._eventListeners === null && (this._eventListeners = []);
			var a = this._eventListeners;
			if (Bp(a, e, t, n) === -1) {
				var o = this, s = t;
				n != null && typeof n != "boolean" && !0 === n.once && (s = function(r) {
					o.removeEventListener(e, t, n), typeof t == "function" ? t.call(this, r) : t.handleEvent(r);
				}), r !== null && (i = o.removeEventListener.bind(o, e, t, n), r.addEventListener("abort", i, { once: !0 }), i = r.removeEventListener.bind(r, "abort", i)), r = Rp(n), a.push({
					type: e,
					listener: t,
					optionsOrUseCapture: n,
					attachedListener: s,
					cleanup: i
				}), h(this._fragmentFiber.child, !1, Ip, e, s, r);
			}
			this._eventListeners = a;
		}
	};
	function Ip(e, t, n, r) {
		return b(e).addEventListener(t, n, r), !1;
	}
	Fp.prototype.removeEventListener = function(e, t, n) {
		var r = this._eventListeners;
		if (r !== null && (t = Bp(r, e, t, n), t !== -1)) {
			var i = r[t];
			n = i.attachedListener;
			var a = i.cleanup;
			i = Rp(i.optionsOrUseCapture), h(this._fragmentFiber.child, !1, Lp, e, n, i), r.splice(t, 1), a !== null && a();
		}
	};
	function Lp(e, t, n, r) {
		return b(e).removeEventListener(t, n, r), !1;
	}
	function Rp(e) {
		return e != null && typeof e != "boolean" && (!0 === e.once || e.signal instanceof AbortSignal) ? {
			capture: e.capture,
			passive: e.passive
		} : e;
	}
	function zp(e) {
		return e == null ? "c=0" : typeof e == "boolean" ? "c=" + (e ? "1" : "0") : "c=" + (e.capture ? "1" : "0");
	}
	function Bp(e, t, n, r) {
		if (e.length === 0) return -1;
		r = zp(r);
		for (var i = 0; i < e.length; i++) {
			var a = e[i];
			if (a.type === t && a.listener === n && zp(a.optionsOrUseCapture) === r) return i;
		}
		return -1;
	}
	Fp.prototype.dispatchEvent = function(e) {
		var t = g(this._fragmentFiber);
		if (t === null) return !0;
		t = b(t);
		var n = this._eventListeners;
		if (n !== null && 0 < n.length || !e.bubbles) {
			var r = t.nodeType === 9 ? t.createComment("") : document.createTextNode("");
			if (n) for (var i = 0; i < n.length; i++) {
				var a = n[i];
				r.addEventListener(a.type, a.attachedListener, Rp(a.optionsOrUseCapture));
			}
			if (t.appendChild(r), e = r.dispatchEvent(e), n) for (i = 0; i < n.length; i++) a = n[i], r.removeEventListener(a.type, a.attachedListener, Rp(a.optionsOrUseCapture));
			return t.removeChild(r), e;
		}
		return t.dispatchEvent(e);
	}, Fp.prototype.focus = function(e) {
		h(this._fragmentFiber.child, !0, Vp, e, void 0, void 0);
	};
	function Vp(e, t) {
		return e.tag !== 6 && (e = b(e), pm(e, t));
	}
	Fp.prototype.focusLast = function(e) {
		var t = [];
		h(this._fragmentFiber.child, !0, Hp, t, void 0, void 0);
		for (var n = t.length - 1; 0 <= n && !Vp(t[n], e); n--);
	};
	function Hp(e, t) {
		return t.push(e), !1;
	}
	Fp.prototype.blur = function() {
		var e = g(this._fragmentFiber);
		e !== null && (e = b(e), e = lp(e).activeElement, e !== null && h(this._fragmentFiber.child, !1, Up, e, void 0, void 0));
	};
	function Up(e, t) {
		return e.tag !== 6 && (e = b(e), e === t || e.contains(t) ? (t.blur(), !0) : !1);
	}
	Fp.prototype.observeUsing = function(e) {
		this._observers === null && (this._observers = /* @__PURE__ */ new Set()), this._observers.add(e), h(this._fragmentFiber.child, !1, Wp, e, void 0, void 0);
	};
	function Wp(e, t) {
		return e.tag === 6 || (e = b(e), t.observe(e)), !1;
	}
	Fp.prototype.unobserveUsing = function(e) {
		var t = this._observers;
		if (t !== null && t.has(e)) {
			t.delete(e), h(this._fragmentFiber.child, !1, Gp, e, void 0, void 0);
			for (var n = t = 0; n < Kp.length; n++) {
				var r = Kp[n];
				r.fragmentInstance === this && r.observer === e ? e.unobserve(r.instance) : Kp[t++] = r;
			}
			Kp.length = t;
		}
	};
	function Gp(e, t) {
		return e.tag === 6 || (e = b(e), t.unobserve(e)), !1;
	}
	var Kp = [], qp = !1;
	function Jp(e, t, n) {
		Kp.push({
			fragmentInstance: e,
			observer: t,
			instance: n
		}), qp || (qp = !0, mm(function() {
			qp = !1;
			var e = Kp;
			Kp = [];
			for (var t = 0; t < e.length; t++) {
				var n = e[t];
				n.observer.unobserve(n.instance);
			}
		}));
	}
	Fp.prototype.getClientRects = function() {
		var e = [];
		return h(this._fragmentFiber.child, !1, Yp, e, void 0, void 0), e;
	};
	function Yp(e, t) {
		if (e.tag === 6) {
			e = e.stateNode;
			var n = e.ownerDocument.createRange();
			n.selectNodeContents(e), t.push.apply(t, n.getClientRects());
		} else e = b(e), t.push.apply(t, e.getClientRects());
		return !1;
	}
	Fp.prototype.getRootNode = function(e) {
		var t = g(this._fragmentFiber);
		return t === null ? this : b(t).getRootNode(e);
	}, Fp.prototype.compareDocumentPosition = function(e) {
		var t = g(this._fragmentFiber);
		if (t === null) return Node.DOCUMENT_POSITION_DISCONNECTED;
		var n = [];
		h(this._fragmentFiber.child, !1, Hp, n, void 0, void 0);
		var r = b(t);
		if (n.length === 0) {
			if (n = r, _(this._fragmentFiber)) {
				e: {
					for (t = this._fragmentFiber.return; t !== null;) {
						if (t.tag === 4) {
							t = t.stateNode.containerInfo;
							break e;
						}
						if (t.tag === 3 || t.tag === 5 || t.tag === 27) break;
						t = t.return;
					}
					t = null;
				}
				t != null && (n = t);
			}
			t = this._fragmentFiber;
			var i = r = n.compareDocumentPosition(e);
			return n === e ? i = Node.DOCUMENT_POSITION_CONTAINS : r & Node.DOCUMENT_POSITION_CONTAINED_BY && (n = v(t)[1], n === null ? i = Node.DOCUMENT_POSITION_PRECEDING : (e = b(n).compareDocumentPosition(e), i = e === 0 || e & Node.DOCUMENT_POSITION_FOLLOWING ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)), i |= Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
		}
		t = b(n[0]), i = b(n[n.length - 1]);
		var a = _(this._fragmentFiber) ? t.parentElement : r;
		if (a == null) return Node.DOCUMENT_POSITION_DISCONNECTED;
		r = a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_CONTAINED_BY, a = a.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_CONTAINED_BY;
		var o = t.compareDocumentPosition(e), s = i.compareDocumentPosition(e), c = o & Node.DOCUMENT_POSITION_CONTAINED_BY || s & Node.DOCUMENT_POSITION_CONTAINED_BY;
		return s = r && a && o & Node.DOCUMENT_POSITION_FOLLOWING && s & Node.DOCUMENT_POSITION_PRECEDING, t = r && t === e || a && i === e || c || s ? Node.DOCUMENT_POSITION_CONTAINED_BY : !r && t === e || !a && i === e ? Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC : o, t & Node.DOCUMENT_POSITION_DISCONNECTED || t & Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC || Xp(t, this._fragmentFiber, n[0], n[n.length - 1], e) ? t : Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
	};
	function Xp(e, t, n, r, i) {
		var a = Nt(i);
		if (e & Node.DOCUMENT_POSITION_CONTAINED_BY) {
			if (n = !!a) e: {
				for (; a !== null;) {
					if (a.tag === 7 && (a === t || a.alternate === t)) {
						n = !0;
						break e;
					}
					a = a.return;
				}
				n = !1;
			}
			return n;
		}
		if (e & Node.DOCUMENT_POSITION_CONTAINS) {
			if (a === null) return a = i.ownerDocument, i === a || i === a.documentElement || i === a.body;
			e: {
				for (a = t, t = g(t); a !== null;) {
					if (!(a.tag !== 5 && a.tag !== 3 && a.tag !== 27 || a !== t && a.alternate !== t)) {
						a = !0;
						break e;
					}
					a = a.return;
				}
				a = !1;
			}
			return a;
		}
		return e & Node.DOCUMENT_POSITION_PRECEDING ? ((t = !!a) && !(t = a === n) && (t = E(n, a, T), t === null ? t = !1 : (h(t, !0, C, a, n), a = x, x = null, t = a !== null)), t) : e & Node.DOCUMENT_POSITION_FOLLOWING ? ((t = !!a) && !(t = a === r) && (t = E(r, a, T), t === null ? t = !1 : (h(t, !0, w, a, r), a = x, S = x = null, t = a !== null)), t) : !1;
	}
	function Zp(e, t) {
		var n = e.ownerDocument.createRange();
		n.selectNodeContents(e), e = n.getBoundingClientRect(), window.scrollTo(window.scrollX + e.left, t ? window.scrollY + e.top : window.scrollY + e.bottom - window.innerHeight);
	}
	Fp.prototype.scrollIntoView = function(e) {
		if (typeof e == "object") throw Error(s(566));
		var t = [];
		h(this._fragmentFiber.child, !1, Hp, t, void 0, void 0);
		var n = !1 !== e;
		if (t.length === 0) {
			var r = v(this._fragmentFiber);
			if (r = n ? r[1] || r[0] || g(this._fragmentFiber) : r[0] || r[1], r === null) return;
			if (r.tag === 6) {
				e = b(r), Zp(e, n);
				return;
			}
			if (r = b(r), r.nodeType !== 9) {
				if (r.nodeType === 11) {
					n = "host" in r ? r.host : null, n !== null && n.scrollIntoView(e);
					return;
				}
				r.scrollIntoView(e);
			}
		}
		for (r = n ? t.length - 1 : 0; r !== (n ? -1 : t.length);) {
			var i = t[r];
			i.tag === 6 ? (i = b(i), Zp(i, n)) : b(i).scrollIntoView(e), r += n ? -1 : 1;
		}
	};
	function Qp(e, t) {
		return e = b(e), $p(e, t), !1;
	}
	function $p(e, t) {
		e.reactFragments ??= /* @__PURE__ */ new Set(), e.reactFragments.add(t);
	}
	function em(e, t) {
		var n = t._eventListeners;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = n[r];
			e.addEventListener(i.type, i.attachedListener, Rp(i.optionsOrUseCapture));
		}
		e.nodeType !== 3 && (n = t._observers, n !== null && n.forEach(function(n) {
			for (var r = 0, i = 0; i < Kp.length; i++) {
				var a = Kp[i];
				(a.fragmentInstance !== t || a.observer !== n || a.instance !== e) && (Kp[r++] = a);
			}
			Kp.length = r, n.observe(e);
		}), $p(e, t));
	}
	function tm(e, t) {
		var n = t._eventListeners;
		if (n !== null) for (var r = 0; r < n.length; r++) {
			var i = n[r];
			e.removeEventListener(i.type, i.attachedListener, Rp(i.optionsOrUseCapture));
		}
		e.nodeType !== 3 && (n = t._observers, n !== null && n.forEach(function(n) {
			typeof n.rootMargin == "string" ? Jp(t, n, e) : n.unobserve(e);
		}), e.reactFragments != null && e.reactFragments.delete(t));
	}
	function nm(e) {
		var t = e.firstChild;
		for (t && t.nodeType === 10 && (t = t.nextSibling); t;) {
			var n = t;
			switch (t = t.nextSibling, n.nodeName) {
				case "HTML":
				case "HEAD":
				case "BODY":
					nm(n), Mt(n);
					continue;
				case "SCRIPT":
				case "STYLE": continue;
				case "LINK": if (n.rel.toLowerCase() === "stylesheet") continue;
			}
			e.removeChild(n);
		}
	}
	function rm(e, t, n, r) {
		for (; e.nodeType === 1;) {
			var i = n;
			if (e.nodeName.toLowerCase() !== t.toLowerCase()) {
				if (!r && (e.nodeName !== "INPUT" || e.type !== "hidden")) break;
			} else if (!r) {
				if (t === "input" && e.type === "hidden") {
					var a = i.name == null ? null : "" + i.name;
					if (i.type === "hidden" && e.getAttribute("name") === a) return e;
				} else return e;
			} else if (!e[At]) switch (t) {
				case "meta":
					if (!e.hasAttribute("itemprop")) break;
					return e;
				case "link":
					if (a = e.getAttribute("rel"), a === "stylesheet" && e.hasAttribute("data-precedence") || a !== i.rel || e.getAttribute("href") !== (i.href == null || i.href === "" ? null : i.href) || e.getAttribute("crossorigin") !== (i.crossOrigin == null ? null : i.crossOrigin) || e.getAttribute("title") !== (i.title == null ? null : i.title)) break;
					return e;
				case "style":
					if (e.hasAttribute("data-precedence")) break;
					return e;
				case "script":
					if (a = e.getAttribute("src"), (a !== (i.src == null ? null : i.src) || e.getAttribute("type") !== (i.type == null ? null : i.type) || e.getAttribute("crossorigin") !== (i.crossOrigin == null ? null : i.crossOrigin)) && a && e.hasAttribute("async") && !e.hasAttribute("itemprop")) break;
					return e;
				default: return e;
			}
			if (e = lm(e.nextSibling), e === null) break;
		}
		return null;
	}
	function im(e, t, n) {
		if (t === "") return null;
		for (; e.nodeType !== 3;) if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !n || (e = lm(e.nextSibling), e === null)) return null;
		return e;
	}
	function am(e, t) {
		for (; e.nodeType !== 8;) if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !t || (e = lm(e.nextSibling), e === null)) return null;
		return e;
	}
	function om(e) {
		return e.data === "$?" || e.data === "$~";
	}
	function sm(e) {
		return e.data === "$!" || e.data === "$?" && e.ownerDocument.readyState !== "loading";
	}
	function cm(e, t) {
		var n = e.ownerDocument;
		if (e.data === "$~") e._reactRetry = t;
		else if (e.data !== "$?" || n.readyState !== "loading") t();
		else {
			var r = function() {
				t(), n.removeEventListener("DOMContentLoaded", r);
			};
			n.addEventListener("DOMContentLoaded", r), e._reactRetry = r;
		}
	}
	function lm(e) {
		for (; e != null; e = e.nextSibling) {
			var t = e.nodeType;
			if (t === 1 || t === 3) break;
			if (t === 8) {
				if (t = e.data, t === "$" || t === "$!" || t === "$?" || t === "$~" || t === "&" || t === "F!" || t === "F") break;
				if (t === "/$" || t === "/&") return null;
			}
		}
		return e;
	}
	var um = null;
	function dm(e) {
		e = e.nextSibling;
		for (var t = 0; e;) {
			if (e.nodeType === 8) {
				var n = e.data;
				if (n === "/$" || n === "/&") {
					if (t === 0) return lm(e.nextSibling);
					t--;
				} else n !== "$" && n !== "$!" && n !== "$?" && n !== "$~" && n !== "&" || t++;
			}
			e = e.nextSibling;
		}
		return null;
	}
	function fm(e) {
		e = e.previousSibling;
		for (var t = 0; e;) {
			if (e.nodeType === 8) {
				var n = e.data;
				if (n === "$" || n === "$!" || n === "$?" || n === "$~" || n === "&") {
					if (t === 0) return e;
					t--;
				} else n !== "/$" && n !== "/&" || t++;
			}
			e = e.previousSibling;
		}
		return null;
	}
	function pm(e, t) {
		function n() {
			r = !0;
		}
		if (e.ownerDocument.activeElement === e) return !0;
		var r = !1;
		try {
			e.ownerDocument.addEventListener("focus", n, !0), (e.focus || HTMLElement.prototype.focus).call(e, t);
		} finally {
			e.ownerDocument.removeEventListener("focus", n, !0);
		}
		return r;
	}
	function mm(e) {
		yp(function() {
			yp(function(t) {
				return e(t);
			});
		});
	}
	function hm(e, t, n) {
		switch (t = lp(n), e) {
			case "html":
				if (e = t.documentElement, !e) throw Error(s(452));
				return e;
			case "head":
				if (e = t.head, !e) throw Error(s(453));
				return e;
			case "body":
				if (e = t.body, !e) throw Error(s(454));
				return e;
			default: throw Error(s(451));
		}
	}
	function gm(e, t, n) {
		for (var r in n) {
			var i = n[r];
			n.hasOwnProperty(r) && i != null && $(e, t, r, null, rp, i);
		}
		n.dangerouslySetInnerHTML != null && (e.textContent = ""), e.onclick === yn && (e.onclick = null), Mt(e);
	}
	function _m(e) {
		for (var t = e.attributes; t.length;) e.removeAttributeNode(t[0]);
		Mt(e);
	}
	var vm = /* @__PURE__ */ new Map(), ym = /* @__PURE__ */ new Set();
	function bm(e) {
		if (typeof e.getRootNode == "function") {
			var t = e.getRootNode();
			if (t.nodeType === 9 || t.nodeType === 11) return t;
		}
		return e.nodeType === 9 ? e : e.ownerDocument;
	}
	var xm = P.d;
	P.d = {
		f: Sm,
		r: Cm,
		D: Em,
		C: Dm,
		L: Om,
		m: km,
		X: jm,
		S: Am,
		M: Mm
	};
	function Sm() {
		var e = xm.f(), t = zd();
		return e || t;
	}
	function Cm(e) {
		var t = Pt(e);
		t !== null && t.tag === 5 && t.type === "form" ? rc(t) : xm.r(e);
	}
	var wm = typeof document > "u" ? null : document;
	function Tm(e, t, n) {
		var r = wm;
		if (r && typeof t == "string" && t) {
			var i = rn(t);
			i = "link[rel=\"" + e + "\"][href=\"" + i + "\"]", typeof n == "string" && (i += "[crossorigin=\"" + n + "\"]"), ym.has(i) || (ym.add(i), e = {
				rel: e,
				crossOrigin: n,
				href: t
			}, r.querySelector(i) === null && (t = r.createElement("link"), np(t, "link", e), Lt(t), r.head.appendChild(t)));
		}
	}
	function Em(e) {
		xm.D(e), Tm("dns-prefetch", e, null);
	}
	function Dm(e, t) {
		xm.C(e, t), Tm("preconnect", e, t);
	}
	function Om(e, t, n) {
		xm.L(e, t, n);
		var r = wm;
		if (r && e && t) {
			var i = "link[rel=\"preload\"][as=\"" + rn(t) + "\"]";
			t === "image" && n && n.imageSrcSet ? (i += "[imagesrcset=\"" + rn(n.imageSrcSet) + "\"]", typeof n.imageSizes == "string" && (i += "[imagesizes=\"" + rn(n.imageSizes) + "\"]")) : i += "[href=\"" + rn(e) + "\"]";
			var a = i;
			switch (t) {
				case "style":
					a = Pm(e);
					break;
				case "script": a = Rm(e);
			}
			if (!(vm.has(a) || (e = D({
				rel: "preload",
				href: t === "image" && n && n.imageSrcSet ? void 0 : e,
				as: t
			}, n), vm.set(a, e), r.querySelector(i) !== null || t === "style" && r.querySelector(Fm(a)) || t === "script" && r.querySelector(zm(a))))) {
				var o = r.createElement("link");
				np(o, "link", e), t === "style" && (o[jt] = !0, o.onload = o.onerror = function() {
					Rt(o);
				}), Lt(o), r.head.appendChild(o);
			}
		}
	}
	function km(e, t) {
		xm.m(e, t);
		var n = wm;
		if (n && e) {
			var r = t && typeof t.as == "string" ? t.as : "script", i = "link[rel=\"modulepreload\"][as=\"" + rn(r) + "\"][href=\"" + rn(e) + "\"]", a = i;
			switch (r) {
				case "audioworklet":
				case "paintworklet":
				case "serviceworker":
				case "sharedworker":
				case "worker":
				case "script": a = Rm(e);
			}
			if (!vm.has(a) && (e = D({
				rel: "modulepreload",
				href: e
			}, t), vm.set(a, e), n.querySelector(i) === null)) {
				switch (r) {
					case "audioworklet":
					case "paintworklet":
					case "serviceworker":
					case "sharedworker":
					case "worker":
					case "script": if (n.querySelector(zm(a))) return;
				}
				r = n.createElement("link"), np(r, "link", e), Lt(r), n.head.appendChild(r);
			}
		}
	}
	function Am(e, t, n) {
		xm.S(e, t, n);
		var r = wm;
		if (r && e) {
			var i = It(r).hoistableStyles, a = Pm(e);
			t ||= "default";
			var o = i.get(a);
			if (!o) {
				var s = {
					loading: 0,
					preload: null
				};
				if (o = r.querySelector(Fm(a))) s.loading = 5;
				else {
					e = D({
						rel: "stylesheet",
						href: e,
						"data-precedence": t
					}, n), (n = vm.get(a)) && Hm(e, n);
					var c = o = r.createElement("link");
					Lt(c), np(c, "link", e), c._p = new Promise(function(e, t) {
						c.onload = e, c.onerror = t;
					}), c.addEventListener("load", function() {
						s.loading |= 1;
					}), c.addEventListener("error", function() {
						s.loading |= 2;
					}), s.loading |= 4, Vm(o, t, r);
				}
				o = {
					type: "stylesheet",
					instance: o,
					count: 1,
					state: s
				}, i.set(a, o);
			}
		}
	}
	function jm(e, t) {
		xm.X(e, t);
		var n = wm;
		if (n && e) {
			var r = It(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = D({
				src: e,
				async: !0
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), Lt(a), np(a, "link", e), n.head.appendChild(a)), a = {
				type: "script",
				instance: a,
				count: 1,
				state: null
			}, r.set(i, a));
		}
	}
	function Mm(e, t) {
		xm.M(e, t);
		var n = wm;
		if (n && e) {
			var r = It(n).hoistableScripts, i = Rm(e), a = r.get(i);
			a || (a = n.querySelector(zm(i)), a || (e = D({
				src: e,
				async: !0,
				type: "module"
			}, t), (t = vm.get(i)) && Um(e, t), a = n.createElement("script"), Lt(a), np(a, "link", e), n.head.appendChild(a)), a = {
				type: "script",
				instance: a,
				count: 1,
				state: null
			}, r.set(i, a));
		}
	}
	function Nm(e, t, n, r) {
		var i = (i = Te.current) ? bm(i) : null;
		if (!i) throw Error(s(446));
		switch (e) {
			case "meta":
			case "title": return null;
			case "style": return typeof n.precedence == "string" && typeof n.href == "string" ? (n = Pm(n.href), t = It(i).hoistableStyles, r = t.get(n), r || (r = {
				type: "style",
				instance: null,
				count: 0,
				state: null
			}, t.set(n, r)), r) : {
				type: "void",
				instance: null,
				count: 0,
				state: null
			};
			case "link":
				if (n.rel === "stylesheet" && typeof n.href == "string" && typeof n.precedence == "string") {
					e = Pm(n.href);
					var a = It(i).hoistableStyles, o = a.get(e);
					if (o || (i = i.ownerDocument || i, o = {
						type: "stylesheet",
						instance: null,
						count: 0,
						state: {
							loading: 0,
							preload: null
						}
					}, a.set(e, o), (a = i.querySelector(Fm(e))) ? a._p || (o.instance = a, o.state.loading = 5) : (a = vm.get(e), a || (a = {
						rel: "preload",
						as: "style",
						href: n.href,
						crossOrigin: n.crossOrigin,
						integrity: n.integrity,
						media: n.media,
						hrefLang: n.hrefLang,
						referrerPolicy: n.referrerPolicy
					}, vm.set(e, a)), Lm(i, e, a, o.state))), t && r === null) throw Error(s(528, ""));
					return o;
				}
				if (t && r !== null) throw Error(s(529, ""));
				return null;
			case "script": return t = n.async, n = n.src, typeof n == "string" && t && typeof t != "function" && typeof t != "symbol" ? (n = Rm(n), t = It(i).hoistableScripts, r = t.get(n), r || (r = {
				type: "script",
				instance: null,
				count: 0,
				state: null
			}, t.set(n, r)), r) : {
				type: "void",
				instance: null,
				count: 0,
				state: null
			};
			default: throw Error(s(444, e));
		}
	}
	function Pm(e) {
		return "href=\"" + rn(e) + "\"";
	}
	function Fm(e) {
		return "link[rel=\"stylesheet\"][" + e + "]";
	}
	function Im(e) {
		return D({}, e, {
			"data-precedence": e.precedence,
			precedence: null
		});
	}
	function Lm(e, t, n, r) {
		if (t = e.querySelector("link[rel=\"preload\"][as=\"style\"][" + t + "]")) {
			if (!0 !== t[jt]) {
				r.loading = 1;
				return;
			}
		} else t = e.createElement("link"), t[jt] = !0, t.onload = t.onerror = Rt.bind(null, t), np(t, "link", n), Lt(t), e.head.appendChild(t);
		r.preload = t, t.addEventListener("load", function() {
			return r.loading |= 1;
		}), t.addEventListener("error", function() {
			return r.loading |= 2;
		});
	}
	function Rm(e) {
		return "[src=\"" + rn(e) + "\"]";
	}
	function zm(e) {
		return "script[async]" + e;
	}
	function Bm(e, t, n) {
		if (t.count++, t.instance === null) switch (t.type) {
			case "style":
				var r = e.querySelector("style[data-href~=\"" + rn(n.href) + "\"]");
				if (r) return t.instance = r, Lt(r), r;
				var i = D({}, n, {
					"data-href": n.href,
					"data-precedence": n.precedence,
					href: null,
					precedence: null
				});
				return r = (e.ownerDocument || e).createElement("style"), Lt(r), np(r, "style", i), Vm(r, n.precedence, e), t.instance = r;
			case "stylesheet":
				i = Pm(n.href);
				var a = e.querySelector(Fm(i));
				if (a) return t.state.loading |= 4, t.instance = a, Lt(a), a;
				r = Im(n), (i = vm.get(i)) && Hm(r, i), a = (e.ownerDocument || e).createElement("link"), Lt(a);
				var o = a;
				return o._p = new Promise(function(e, t) {
					o.onload = e, o.onerror = t;
				}), np(a, "link", r), t.state.loading |= 4, Vm(a, n.precedence, e), t.instance = a;
			case "script": return a = Rm(n.src), (i = e.querySelector(zm(a))) ? (t.instance = i, Lt(i), i) : (r = n, (i = vm.get(a)) && (r = D({}, n), Um(r, i)), e = e.ownerDocument || e, i = e.createElement("script"), Lt(i), np(i, "link", r), e.head.appendChild(i), t.instance = i);
			case "void": return null;
			default: throw Error(s(443, t.type));
		}
		else t.type === "stylesheet" && !(t.state.loading & 4) && (r = t.instance, t.state.loading |= 4, Vm(r, n.precedence, e));
		return t.instance;
	}
	function Vm(e, t, n) {
		for (var r = n.querySelectorAll("link[rel=\"stylesheet\"][data-precedence],style[data-precedence]"), i = r.length ? r[r.length - 1] : null, a = i, o = 0; o < r.length; o++) {
			var s = r[o];
			if (s.dataset.precedence === t) a = s;
			else if (a !== i) break;
		}
		a ? a.parentNode.insertBefore(e, a.nextSibling) : (t = n.nodeType === 9 ? n.head : n, t.insertBefore(e, t.firstChild));
	}
	function Hm(e, t) {
		e.crossOrigin ??= t.crossOrigin, e.referrerPolicy ??= t.referrerPolicy, e.title ??= t.title;
	}
	function Um(e, t) {
		e.crossOrigin ??= t.crossOrigin, e.referrerPolicy ??= t.referrerPolicy, e.integrity ??= t.integrity;
	}
	var Wm = null;
	function Gm(e, t, n) {
		if (Wm === null) {
			var r = /* @__PURE__ */ new Map(), i = Wm = /* @__PURE__ */ new Map();
			i.set(n, r);
		} else i = Wm, r = i.get(n), r || (r = /* @__PURE__ */ new Map(), i.set(n, r));
		if (r.has(e)) return r;
		for (r.set(e, null), n = n.getElementsByTagName(e), i = 0; i < n.length; i++) {
			var a = n[i];
			if (!(a[At] || a[Ct] || e === "link" && a.getAttribute("rel") === "stylesheet") && a.namespaceURI !== "http://www.w3.org/2000/svg") {
				var o = a.getAttribute(t) || "";
				o = e + o;
				var s = r.get(o);
				s ? s.push(a) : r.set(o, [a]);
			}
		}
		return r;
	}
	function Km(e, t, n) {
		e = e.ownerDocument || e, e.head.insertBefore(n, t === "title" ? e.querySelector("head > title") : null);
	}
	function qm(e, t, n) {
		if (n === 1 || t.itemProp != null) return !1;
		switch (e) {
			case "meta":
			case "title": return !0;
			case "style":
				if (typeof t.precedence != "string" || typeof t.href != "string" || t.href === "") break;
				return !0;
			case "link":
				if (typeof t.rel != "string" || typeof t.href != "string" || t.href === "" || t.onLoad || t.onError) break;
				return t.rel !== "stylesheet" || (e = t.disabled, typeof t.precedence == "string" && e == null);
			case "script": if (t.async && typeof t.async != "function" && typeof t.async != "symbol" && !t.onLoad && !t.onError && t.src && typeof t.src == "string") return !0;
		}
		return !1;
	}
	function Jm(e, t) {
		return e === "img" && t.src != null && t.src !== "" && t.onLoad == null && t.loading !== "lazy";
	}
	function Ym(e) {
		return !(e.type === "stylesheet" && !(e.state.loading & 3));
	}
	function Xm(e) {
		return (e.width || 100) * (e.height || 100) * (typeof devicePixelRatio == "number" ? devicePixelRatio : 1) * .25;
	}
	function Zm(e, t) {
		typeof t.decode == "function" && (e.imgCount++, t.complete || (e.imgBytes += Xm(t), e.suspenseyImages.push(t)), e = rh.bind(e), t.decode().then(e, e));
	}
	function Qm(e, t, n, r) {
		if (n.type === "stylesheet" && (typeof r.media != "string" || !1 !== matchMedia(r.media).matches) && !(n.state.loading & 4)) {
			if (n.instance === null) {
				var i = Pm(r.href), a = t.querySelector(Fm(i));
				if (a) {
					t = a._p, typeof t == "object" && t && typeof t.then == "function" && (e.count++, e = nh.bind(e), t.then(e, e)), n.state.loading |= 4, n.instance = a, Lt(a);
					return;
				}
				a = t.ownerDocument || t, r = Im(r), (i = vm.get(i)) && Hm(r, i), a = a.createElement("link"), Lt(a);
				var o = a;
				o._p = new Promise(function(e, t) {
					o.onload = e, o.onerror = t;
				}), np(a, "link", r), n.instance = a;
			}
			e.stylesheets === null && (e.stylesheets = /* @__PURE__ */ new Map()), e.stylesheets.set(n, t), (t = n.state.preload) && !(n.state.loading & 3) && (e.count++, n = nh.bind(e), t.addEventListener("load", n), t.addEventListener("error", n));
		}
	}
	var $m = 0;
	function eh(e, t) {
		return e.stylesheets && e.count === 0 && ah(e, e.stylesheets), 0 < e.count || 0 < e.imgCount ? function(n) {
			var r = setTimeout(function() {
				if (e.stylesheets && ah(e, e.stylesheets), e.unsuspend) {
					var t = e.unsuspend;
					e.unsuspend = null, t();
				}
			}, 6e4 + t);
			0 < e.imgBytes && $m === 0 && ($m = 62500 * op());
			var i = setTimeout(function() {
				if (e.waitingForImages = !1, e.count === 0 && (e.stylesheets && ah(e, e.stylesheets), e.unsuspend)) {
					var t = e.unsuspend;
					e.unsuspend = null, t();
				}
			}, (e.imgBytes > $m ? 50 : 800) + t);
			return e.unsuspend = n, function() {
				e.unsuspend = null, clearTimeout(r), clearTimeout(i);
			};
		} : null;
	}
	function th(e) {
		if (e.count === 0 && (e.imgCount === 0 || !e.waitingForImages)) {
			if (e.stylesheets) ah(e, e.stylesheets);
			else if (e.unsuspend) {
				var t = e.unsuspend;
				e.unsuspend = null, t();
			}
		}
	}
	function nh() {
		this.count--, th(this);
	}
	function rh() {
		this.imgCount--, th(this);
	}
	var ih = null;
	function ah(e, t) {
		e.stylesheets = null, e.unsuspend !== null && (e.count++, ih = /* @__PURE__ */ new Map(), t.forEach(oh, e), ih = null, nh.call(e));
	}
	function oh(e, t) {
		if (!(t.state.loading & 4)) {
			var n = ih.get(e);
			if (n) var r = n.get(null);
			else {
				n = /* @__PURE__ */ new Map(), ih.set(e, n);
				for (var i = e.querySelectorAll("link[data-precedence],style[data-precedence]"), a = 0; a < i.length; a++) {
					var o = i[a];
					(o.nodeName === "LINK" || o.getAttribute("media") !== "not all") && (n.set(o.dataset.precedence, o), r = o);
				}
				r && n.set(null, r);
			}
			i = t.instance, o = i.getAttribute("data-precedence"), a = n.get(o) || r, a === r && n.set(null, i), n.set(o, i), this.count++, r = nh.bind(this), i.addEventListener("load", r), i.addEventListener("error", r), a ? a.parentNode.insertBefore(i, a.nextSibling) : (e = e.nodeType === 9 ? e.head : e, e.insertBefore(i, e.firstChild)), t.state.loading |= 4;
		}
	}
	var sh = {
		$$typeof: ie,
		Provider: null,
		Consumer: null,
		_currentValue: ve,
		_currentValue2: ve,
		_threadCount: 0
	};
	function ch(e, t, n, r, i, a, o, s, c) {
		this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = ft(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = ft(0), this.hiddenUpdates = ft(null), this.identifierPrefix = r, this.onUncaughtError = i, this.onCaughtError = a, this.onRecoverableError = o, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = c, this.transitionTypes = null, this.incompleteTransitions = /* @__PURE__ */ new Map();
	}
	function lh(e, t, n, r, i, a, o, s, c, l, u, d) {
		return e = new ch(e, t, n, o, c, l, u, d, s), t = 1, !0 === a && (t |= 24), a = Ni(3, null, null, t), e.current = a, a.stateNode = e, t = Ma(), t.refCount++, e.pooledCache = t, t.refCount++, a.memoizedState = {
			element: r,
			isDehydrated: n,
			cache: t
		}, ho(a), e;
	}
	function uh(e) {
		return e ? e = ji : ji;
	}
	function dh(e, t, n, r, i, a) {
		i = uh(i), r.context === null ? r.context = i : r.pendingContext = i, r = _o(t), r.payload = { element: n }, a = a === void 0 ? null : a, a !== null && (r.callback = a), n = vo(e, r, t), n !== null && (Pd(n, e, t), yo(n, e, t));
	}
	function fh(e, t) {
		if (e = e.memoizedState, e !== null && e.dehydrated !== null) {
			var n = e.retryLane;
			e.retryLane = n !== 0 && n < t ? n : t;
		}
	}
	function ph(e, t) {
		fh(e, t), (e = e.alternate) && fh(e, t);
	}
	function mh(e) {
		if (e.tag === 13 || e.tag === 31) {
			var t = Oi(e, 67108864);
			t !== null && Pd(t, e, 67108864), ph(e, 67108864);
		}
	}
	function hh(e) {
		if (e.tag === 13 || e.tag === 31) {
			var t = jd();
			t = vt(t);
			var n = Oi(e, t);
			n !== null && Pd(n, e, t), ph(e, t);
		}
	}
	var gh = !0;
	function _h(e, t, n, r) {
		var i = N.T;
		N.T = null;
		var a = P.p;
		try {
			P.p = 2, yh(e, t, n, r);
		} finally {
			P.p = a, N.T = i;
		}
	}
	function vh(e, t, n, r) {
		var i = N.T;
		N.T = null;
		var a = P.p;
		try {
			P.p = 8, yh(e, t, n, r);
		} finally {
			P.p = a, N.T = i;
		}
	}
	function yh(e, t, n, r) {
		if (gh) {
			var i = bh(r);
			if (i === null) Kf(e, t, r, xh, n), Mh(e, r);
			else if (Ph(i, e, t, n, r)) r.stopPropagation();
			else if (Mh(e, r), t & 4 && -1 < jh.indexOf(e)) {
				for (; i !== null;) {
					var a = Pt(i);
					if (a !== null) switch (a.tag) {
						case 3:
							if (a = a.stateNode, a.current.memoizedState.isDehydrated) {
								var o = ot(a.pendingLanes);
								if (o !== 0) {
									var s = a;
									for (s.pendingLanes |= 2, s.entangledLanes |= 2; o;) {
										var c = 1 << 31 - et(o);
										s.entanglements[1] |= c, o &= ~c;
									}
									Ef(a), !(K & 6) && (gd = Ue() + 500, Df(0, !1));
								}
							}
							break;
						case 31:
						case 13: s = Oi(a, 2), s !== null && Pd(s, a, 2), zd(), ph(a, 2);
					}
					if (a = bh(r), a === null && Kf(e, t, r, xh, n), a === i) break;
					i = a;
				}
				i !== null && r.stopPropagation();
			} else Kf(e, t, r, null, n);
		}
	}
	function bh(e) {
		return e = xn(e), Sh(e);
	}
	var xh = null;
	function Sh(e) {
		if (xh = null, e = Nt(e), e !== null) {
			var t = l(e);
			if (t === null) e = null;
			else {
				var n = t.tag;
				if (n === 13) {
					if (e = u(t), e !== null) return e;
					e = null;
				} else if (n === 31) {
					if (e = d(t), e !== null) return e;
					e = null;
				} else if (n === 3) {
					if (t.stateNode.current.memoizedState.isDehydrated) return t.tag === 3 ? t.stateNode.containerInfo : null;
					e = null;
				} else t !== e && (e = null);
			}
		}
		return xh = e, null;
	}
	function Ch(e) {
		switch (e) {
			case "beforetoggle":
			case "cancel":
			case "click":
			case "close":
			case "contextmenu":
			case "copy":
			case "cut":
			case "auxclick":
			case "dblclick":
			case "dragend":
			case "dragstart":
			case "drop":
			case "focusin":
			case "focusout":
			case "input":
			case "invalid":
			case "keydown":
			case "keypress":
			case "keyup":
			case "mousedown":
			case "mouseup":
			case "paste":
			case "pause":
			case "play":
			case "pointercancel":
			case "pointerdown":
			case "pointerup":
			case "ratechange":
			case "reset":
			case "seeked":
			case "submit":
			case "toggle":
			case "touchcancel":
			case "touchend":
			case "touchstart":
			case "volumechange":
			case "change":
			case "selectionchange":
			case "textInput":
			case "compositionstart":
			case "compositionend":
			case "compositionupdate":
			case "beforeblur":
			case "afterblur":
			case "beforeinput":
			case "blur":
			case "fullscreenchange":
			case "fullscreenerror":
			case "focus":
			case "hashchange":
			case "popstate":
			case "select":
			case "selectstart": return 2;
			case "drag":
			case "dragenter":
			case "dragexit":
			case "dragleave":
			case "dragover":
			case "mousemove":
			case "mouseout":
			case "mouseover":
			case "pointermove":
			case "pointerout":
			case "pointerover":
			case "resize":
			case "scroll":
			case "touchmove":
			case "wheel":
			case "mouseenter":
			case "mouseleave":
			case "pointerenter":
			case "pointerleave": return 8;
			case "message": switch (We()) {
				case I: return 2;
				case Ge: return 8;
				case Ke:
				case qe: return 32;
				case Je: return 268435456;
				default: return 32;
			}
			default: return 32;
		}
	}
	var wh = !1, Th = null, Eh = null, Dh = null, Oh = /* @__PURE__ */ new Map(), kh = /* @__PURE__ */ new Map(), Ah = [], jh = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(" ");
	function Mh(e, t) {
		switch (e) {
			case "focusin":
			case "focusout":
				Th = null;
				break;
			case "dragenter":
			case "dragleave":
				Eh = null;
				break;
			case "mouseover":
			case "mouseout":
				Dh = null;
				break;
			case "pointerover":
			case "pointerout":
				Oh.delete(t.pointerId);
				break;
			case "gotpointercapture":
			case "lostpointercapture": kh.delete(t.pointerId);
		}
	}
	function Nh(e, t, n, r, i, a) {
		return e === null || e.nativeEvent !== a ? (e = {
			blockedOn: t,
			domEventName: n,
			eventSystemFlags: r,
			nativeEvent: a,
			targetContainers: [i]
		}, t !== null && (t = Pt(t), t !== null && mh(t)), e) : (e.eventSystemFlags |= r, t = e.targetContainers, i !== null && t.indexOf(i) === -1 && t.push(i), e);
	}
	function Ph(e, t, n, r, i) {
		switch (t) {
			case "focusin": return Th = Nh(Th, e, t, n, r, i), !0;
			case "dragenter": return Eh = Nh(Eh, e, t, n, r, i), !0;
			case "mouseover": return Dh = Nh(Dh, e, t, n, r, i), !0;
			case "pointerover":
				var a = i.pointerId;
				return Oh.set(a, Nh(Oh.get(a) || null, e, t, n, r, i)), !0;
			case "gotpointercapture": return a = i.pointerId, kh.set(a, Nh(kh.get(a) || null, e, t, n, r, i)), !0;
		}
		return !1;
	}
	function Fh(e) {
		var t = Nt(e.target);
		if (t !== null) {
			var n = l(t);
			if (n !== null) {
				if (t = n.tag, t === 13) {
					if (t = u(n), t !== null) {
						e.blockedOn = t, xt(e.priority, function() {
							hh(n);
						});
						return;
					}
				} else if (t === 31) {
					if (t = d(n), t !== null) {
						e.blockedOn = t, xt(e.priority, function() {
							hh(n);
						});
						return;
					}
				} else if (t === 3 && n.stateNode.current.memoizedState.isDehydrated) {
					e.blockedOn = n.tag === 3 ? n.stateNode.containerInfo : null;
					return;
				}
			}
		}
		e.blockedOn = null;
	}
	function Ih(e) {
		if (e.blockedOn !== null) return !1;
		for (var t = e.targetContainers; 0 < t.length;) {
			var n = bh(e.nativeEvent);
			if (n === null) {
				n = e.nativeEvent;
				var r = new n.constructor(n.type, n);
				bn = r, n.target.dispatchEvent(r), bn = null;
			} else return t = Pt(n), t !== null && mh(t), e.blockedOn = n, !1;
			t.shift();
		}
		return !0;
	}
	function Lh(e, t, n) {
		Ih(e) && n.delete(t);
	}
	function Rh() {
		wh = !1, Th !== null && Ih(Th) && (Th = null), Eh !== null && Ih(Eh) && (Eh = null), Dh !== null && Ih(Dh) && (Dh = null), Oh.forEach(Lh), kh.forEach(Lh);
	}
	function zh(e, n) {
		e.blockedOn === n && (e.blockedOn = null, wh || (wh = !0, t.unstable_scheduleCallback(t.unstable_NormalPriority, Rh)));
	}
	var Bh = null;
	function Vh(e) {
		Bh !== e && (Bh = e, t.unstable_scheduleCallback(t.unstable_NormalPriority, function() {
			Bh === e && (Bh = null);
			for (var t = 0; t < e.length; t += 3) {
				var n = e[t], r = e[t + 1], i = e[t + 2];
				if (typeof r != "function") {
					if (Sh(r || n) === null) continue;
					break;
				}
				var a = Pt(n);
				a !== null && (e.splice(t, 3), t -= 3, tc(a, {
					pending: !0,
					data: i,
					method: n.method,
					action: r
				}, r, i));
			}
		}));
	}
	function Hh(e) {
		function t(t) {
			return zh(t, e);
		}
		Th !== null && zh(Th, e), Eh !== null && zh(Eh, e), Dh !== null && zh(Dh, e), Oh.forEach(t), kh.forEach(t);
		for (var n = 0; n < Ah.length; n++) {
			var r = Ah[n];
			r.blockedOn === e && (r.blockedOn = null);
		}
		for (; 0 < Ah.length && (n = Ah[0], n.blockedOn === null);) Fh(n), n.blockedOn === null && Ah.shift();
		if (n = (e.ownerDocument || e).$$reactFormReplay, n != null) for (r = 0; r < n.length; r += 3) {
			var i = n[r], a = n[r + 1], o = i[wt] || null;
			if (typeof a == "function") o || Vh(n);
			else if (o) {
				var s = null;
				if (a && a.hasAttribute("formAction")) {
					if (i = a, o = a[wt] || null) s = o.formAction;
					else if (Sh(i) !== null) continue;
				} else s = o.action;
				typeof s == "function" ? n[r + 1] = s : (n.splice(r, 3), r -= 3), Vh(n);
			}
		}
	}
	function Uh() {
		function e(e) {
			e.canIntercept && e.info === "react-transition" && e.intercept({
				handler: function() {
					return new Promise(function(e) {
						return i = e;
					});
				},
				focusReset: "manual",
				scroll: "manual"
			});
		}
		function t() {
			i !== null && (i(), i = null), r || setTimeout(n, 20);
		}
		function n() {
			if (!r && !navigation.transition) {
				var e = navigation.currentEntry;
				e && e.url != null && navigation.navigate(e.url, {
					state: e.getState(),
					info: "react-transition",
					history: "replace"
				});
			}
		}
		if (typeof navigation == "object") {
			var r = !1, i = null;
			return navigation.addEventListener("navigate", e), navigation.addEventListener("navigatesuccess", t), navigation.addEventListener("navigateerror", t), setTimeout(n, 100), function() {
				r = !0, navigation.removeEventListener("navigate", e), navigation.removeEventListener("navigatesuccess", t), navigation.removeEventListener("navigateerror", t), i !== null && (i(), i = null);
			};
		}
	}
	function Wh(e) {
		this._internalRoot = e;
	}
	Gh.prototype.render = Wh.prototype.render = function(e) {
		var t = this._internalRoot;
		if (t === null) throw Error(s(409));
		dh(t.current, jd(), e, t, null, null);
	}, Gh.prototype.unmount = Wh.prototype.unmount = function() {
		var e = this._internalRoot;
		if (e !== null) {
			this._internalRoot = null;
			var t = e.containerInfo;
			dh(e.current, 2, null, e, null, null), zd(), t[Tt] = null;
		}
	};
	function Gh(e) {
		this._internalRoot = e;
	}
	Gh.prototype.unstable_scheduleHydration = function(e) {
		if (e) {
			var t = bt();
			e = {
				blockedOn: null,
				target: e,
				priority: t
			};
			for (var n = 0; n < Ah.length && t !== 0 && t < Ah[n].priority; n++);
			Ah.splice(n, 0, e), n === 0 && Fh(e);
		}
	};
	var Kh = r.version;
	if (Kh !== "19.3.1") throw Error(s(527, Kh, "19.3.1"));
	P.findDOMNode = function(e) {
		var t = e._reactInternals;
		if (t === void 0) throw typeof e.render == "function" ? Error(s(188)) : (e = Object.keys(e).join(","), Error(s(268, e)));
		return e = p(t), e = e === null ? null : m(e), e = e === null ? null : e.stateNode;
	};
	var qh = {
		bundleType: 0,
		version: "19.3.1",
		rendererPackageName: "react-dom",
		currentDispatcherRef: N,
		reconcilerVersion: "19.3.1"
	};
	if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
		var Jh = __REACT_DEVTOOLS_GLOBAL_HOOK__;
		if (!Jh.isDisabled && Jh.supportsFiber) try {
			Ze = Jh.inject(qh), Qe = Jh;
		} catch {}
	}
	e.createRoot = function(e, t) {
		if (!c(e)) throw Error(s(299));
		var n = !1, r = "", i = wc, a = Tc, o = Ec;
		return t != null && (!0 === t.unstable_strictMode && (n = !0), t.identifierPrefix !== void 0 && (r = t.identifierPrefix), t.onUncaughtError !== void 0 && (i = t.onUncaughtError), t.onCaughtError !== void 0 && (a = t.onCaughtError), t.onRecoverableError !== void 0 && (o = t.onRecoverableError)), t = lh(e, 1, !1, null, null, n, r, null, i, a, o, Uh), e[Tt] = t.current, Wf(e), new Wh(t);
	};
})), c = /* @__PURE__ */ e(((e, t) => {
	function n() {
		if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE == "function") try {
			__REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(n);
		} catch (e) {
			console.error(e);
		}
	}
	n(), t.exports = s();
})), l = (e) => (e.match(/\d+[xX]\d+|[A-Z]?[a-z]+|[A-Z]|\d+/g) ?? []).join("-").toLowerCase();
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toLucideIconData.mjs
function u(e, t, n = []) {
	if (t == null) throw Error("[lucide]: iconNode is required when icon name is used");
	return {
		name: l(e),
		size: 24,
		node: t,
		...n.length > 0 ? { aliases: n } : {}
	};
}
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/toCamelCase.mjs
var d = (e) => {
	let t = "", n = !1;
	for (let r of e) r === "-" || r === "_" || r <= " " ? n = t.length > 0 : (t.length === 0 ? t += r.toLowerCase() : t += n ? r.toUpperCase() : r, n = !1);
	return t;
}, f = (e) => {
	let t = d(e);
	return t.charAt(0).toUpperCase() + t.slice(1);
}, p = (...e) => {
	let t = /* @__PURE__ */ new Set();
	for (let n of e) if (typeof n == "string") for (let e of n.split(/\s+/)) e && t.add(e);
	return [...t].join(" ");
}, m = {
	xmlns: "http://www.w3.org/2000/svg",
	width: 24,
	height: 24,
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": 2,
	"stroke-linecap": "round",
	"stroke-linejoin": "round"
};
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/build/buildLucideIconNode.mjs
function h(e) {
	return e != null;
}
function g(e, t = {}) {
	let n = t.attributeNames ?? {}, r = (e) => n[e] ?? e, i = e.size ?? e.width ?? m.width, a = e.size ?? e.height ?? m.height, o = e.aliases?.filter((e) => typeof e == "string" && e.trim() !== "").map((e) => `lucide-${e}`) ?? [], s = [...e.name ? [`lucide-${e.name}`] : [], ...o], c = t.className?.split(" ").filter(Boolean) ?? [], l = t.includeDefaultClasses === !1 ? p(...c) : p("lucide", ...s, ...c), u = t.strokeWidth ?? m["stroke-width"];
	if (t.absoluteStrokeWidth) {
		let n = Number(u) * Number(e.size ?? e.width ?? m.width) / Number(t.size ?? t.width ?? m.width);
		Number.isFinite(n) && (u = n);
	}
	return [
		"svg",
		{
			...Object.entries(m).reduce((e, [t, n]) => (e[r(t)] = n, e), {}),
			..."color" in t && t.color && { [r("stroke")]: t.color },
			..."size" in t && h(t.size) && {
				[r("width")]: t.size,
				[r("height")]: t.size
			},
			..."width" in t && h(t.width) && { [r("width")]: t.width },
			..."height" in t && h(t.height) && { [r("height")]: t.height },
			[r("stroke-width")]: u,
			...l && { [r("class")]: l },
			[r("viewBox")]: `0 0 ${i} ${a}`,
			...t.hasA11yProp === !1 ? { [r("aria-hidden")]: "true" } : {},
			..."attributes" in t && t.attributes
		},
		e.node.map((e) => {
			let [n, i, a] = e, o = t.nonScalingStroke ? {
				[r("vector-effect")]: "non-scaling-stroke",
				...i
			} : i;
			return a ? [
				n,
				o,
				a
			] : [n, o];
		})
	];
}
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/build/buildLucideIconForReact.mjs
function _(e, t = {}) {
	return g(e, {
		...t,
		attributeNames: {
			...t.attributeNames,
			class: "className",
			"stroke-width": "strokeWidth",
			"stroke-linecap": "strokeLinecap",
			"stroke-linejoin": "strokeLinejoin",
			"vector-effect": "vectorEffect"
		}
	});
}
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/shared/src/utils/hasA11yProp.mjs
var v = (e) => {
	if (typeof e != "object" || !e) return !1;
	for (let t in e) if (Object.prototype.hasOwnProperty.call(e, t) && (t.startsWith("aria-") || t === "role" || t === "title") && e[t] != null) return !0;
	return !1;
}, y = n(), b = (0, y.createContext)({}), x = () => (0, y.useContext)(b), S = (0, y.forwardRef)(({ color: e, size: t, width: n, height: r, strokeWidth: i, absoluteStrokeWidth: a, nonScalingStroke: o, className: s = "", children: c, iconNode: l = [], icon: u = {
	node: l,
	aliases: [],
	size: 24
}, ...d }, f) => {
	let { size: m = 24, strokeWidth: h = 2, absoluteStrokeWidth: g = !1, nonScalingStroke: b = !1, color: S = "currentColor", className: C = "" } = x() ?? {}, w = v(d), [T, E, D = []] = _(u, {
		color: e ?? S,
		width: n ?? t ?? m,
		height: r ?? t ?? m,
		strokeWidth: i ?? h,
		absoluteStrokeWidth: a ?? g,
		nonScalingStroke: o ?? b,
		className: p(C, s),
		hasA11yProp: w,
		attributes: d
	});
	return (0, y.createElement)(T, {
		ref: f,
		...E
	}, [...D.map(([e, t]) => (0, y.createElement)(e, t)), ...Array.isArray(c) ? c : [c]]);
});
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/createLucideIcon.mjs
function C(e, t = [], n = []) {
	let r = typeof e == "string" ? u(e, t, n) : e, i = (0, y.forwardRef)(({ className: e, ...t }, n) => (0, y.createElement)(S, {
		ref: n,
		icon: r,
		className: e,
		...t
	}));
	return r.name && (i.displayName = f(r.name)), i;
}
// node_modules/.pnpm/lucide-react@1.91.0_@types+react@19.3.3_react@19.3.1/node_modules/lucide-react/dist/esm/icons/box.mjs
var w = {
	name: "box",
	size: 24,
	node: [
		["path", {
			d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
			key: "hh9hay"
		}],
		["path", {
			d: "m3.3 7 8.7 5 8.7-5",
			key: "g66t2b"
		}],
		["path", {
			d: "M12 22V12",
			key: "d0xqtd"
		}]
	]
};
w.node;
var T = C(w), E = {
	name: "camera",
	size: 24,
	node: [["path", {
		d: "M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z",
		key: "18u6gg"
	}], ["circle", {
		cx: "12",
		cy: "13",
		r: "3",
		key: "1vg3eu"
	}]]
};
E.node;
var D = C(E), O = {
	name: "check",
	size: 24,
	node: [["path", {
		d: "M20 6 9 17l-5-5",
		key: "1gmf2c"
	}]]
};
O.node;
var ee = C(O), te = {
	name: "droplets",
	size: 24,
	node: [["path", {
		d: "M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05",
		key: "1y4i2v"
	}], ["path", {
		d: "M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97",
		key: "6i0rpb"
	}]]
};
te.node;
var ne = C(te), k = {
	name: "flower-2",
	size: 24,
	node: [
		["path", {
			d: "M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1",
			key: "3pnvol"
		}],
		["circle", {
			cx: "12",
			cy: "8",
			r: "2",
			key: "1822b1"
		}],
		["path", {
			d: "M12 10v12",
			key: "6ubwww"
		}],
		["path", {
			d: "M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5",
			key: "1ekthu"
		}],
		["path", {
			d: "M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5",
			key: "i9nrne"
		}]
	]
};
k.node;
var re = C(k), A = {
	name: "grid-2x2",
	size: 24,
	node: [
		["path", {
			d: "M12 3v18",
			key: "108xh3"
		}],
		["path", {
			d: "M3 12h18",
			key: "1i2n21"
		}],
		["rect", {
			x: "3",
			y: "3",
			width: "18",
			height: "18",
			rx: "2",
			key: "h1oib"
		}]
	],
	aliases: ["grid-2-x-2"]
};
A.node;
var ie = C(A), ae = {
	name: "info",
	size: 24,
	node: [
		["circle", {
			cx: "12",
			cy: "12",
			r: "10",
			key: "1mglay"
		}],
		["path", {
			d: "M12 16v-4",
			key: "1dtifu"
		}],
		["path", {
			d: "M12 8h.01",
			key: "e9boi3"
		}]
	]
};
ae.node;
var oe = C(ae), j = {
	name: "languages",
	size: 24,
	node: [
		["path", {
			d: "m5 8 6 6",
			key: "1wu5hv"
		}],
		["path", {
			d: "m4 14 6-6 2-3",
			key: "1k1g8d"
		}],
		["path", {
			d: "M2 5h12",
			key: "or177f"
		}],
		["path", {
			d: "M7 2h1",
			key: "1t2jsx"
		}],
		["path", {
			d: "m22 22-5-10-5 10",
			key: "don7ne"
		}],
		["path", {
			d: "M14 18h6",
			key: "1m8k6r"
		}]
	]
};
j.node;
var se = C(j), M = {
	name: "layers",
	size: 24,
	node: [
		["path", {
			d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
			key: "zw3jo"
		}],
		["path", {
			d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
			key: "1wduqc"
		}],
		["path", {
			d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
			key: "kqbvx6"
		}]
	],
	aliases: ["layers-3"]
};
M.node;
var ce = C(M), le = {
	name: "loader-circle",
	size: 24,
	node: [["path", {
		d: "M21 12a9 9 0 1 1-6.219-8.56",
		key: "13zald"
	}]],
	aliases: ["loader-2"]
};
le.node;
var ue = C(le), de = {
	name: "magnet",
	size: 24,
	node: [
		["path", {
			d: "m12 15 4 4",
			key: "lnac28"
		}],
		["path", {
			d: "M2.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.029-6.029a1 1 0 1 1 3 3l-6.029 6.029a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.365-6.367A1 1 0 0 0 8.716 4.282z",
			key: "nlhkjb"
		}],
		["path", {
			d: "m5 8 4 4",
			key: "j6kj7e"
		}]
	]
};
de.node;
var fe = C(de), pe = {
	name: "maximize-2",
	size: 24,
	node: [
		["path", {
			d: "M15 3h6v6",
			key: "1q9fwt"
		}],
		["path", {
			d: "m21 3-7 7",
			key: "1l2asr"
		}],
		["path", {
			d: "m3 21 7-7",
			key: "tjx5ai"
		}],
		["path", {
			d: "M9 21H3v-6",
			key: "wtvkvv"
		}]
	]
};
pe.node;
var me = C(pe), he = {
	name: "minus",
	size: 24,
	node: [["path", {
		d: "M5 12h14",
		key: "1ays0h"
	}]]
};
he.node;
var ge = C(he), _e = {
	name: "moon",
	size: 24,
	node: [["path", {
		d: "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
		key: "kfwtm"
	}]]
};
_e.node;
var N = C(_e), P = {
	name: "mouse-pointer-2",
	size: 24,
	node: [["path", {
		d: "M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z",
		key: "ptkub"
	}]]
};
P.node;
var ve = C(P), ye = {
	name: "pen-tool",
	size: 24,
	node: [
		["path", {
			d: "m18 13-.654-4.736a4 4 0 0 0-2.756-3.266l-9.163-2.9a2 2 0 0 0-2.017.493l-.82.819a2 2 0 0 0-.492 2.017l2.9 9.163a4 4 0 0 0 3.266 2.756L13 18",
			key: "xomle8"
		}],
		["path", {
			d: "M18.648 12.352a1.205 1.205 0 0 1 1.704 0l1.296 1.296a1.205 1.205 0 0 1 0 1.704l-6.296 6.296a1.205 1.205 0 0 1-1.704 0l-1.296-1.296a1.205 1.205 0 0 1 0-1.704z",
			key: "1l2y8y"
		}],
		["path", {
			d: "m3 3 6.586 6.586",
			key: "1igwcn"
		}],
		["circle", {
			cx: "11",
			cy: "11",
			r: "2",
			key: "xmgehs"
		}]
	]
};
ye.node;
var be = C(ye), xe = {
	name: "pencil",
	size: 24,
	node: [["path", {
		d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
		key: "1a8usu"
	}], ["path", {
		d: "m15 5 4 4",
		key: "1mk7zo"
	}]]
};
xe.node;
var Se = C(xe), F = {
	name: "plus",
	size: 24,
	node: [["path", {
		d: "M5 12h14",
		key: "1ays0h"
	}], ["path", {
		d: "M12 5v14",
		key: "s699le"
	}]]
};
F.node;
var Ce = C(F), we = {
	name: "rotate-ccw",
	size: 24,
	node: [["path", {
		d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
		key: "1357e3"
	}], ["path", {
		d: "M3 3v5h5",
		key: "1xhq8a"
	}]]
};
we.node;
var Te = C(we), Ee = {
	name: "sparkles",
	size: 24,
	node: [
		["path", {
			d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z",
			key: "1s2grr"
		}],
		["path", {
			d: "M20 2v4",
			key: "1rf3ol"
		}],
		["path", {
			d: "M22 4h-4",
			key: "gwowj6"
		}],
		["circle", {
			cx: "4",
			cy: "20",
			r: "2",
			key: "6kqj1y"
		}]
	],
	aliases: ["stars"]
};
Ee.node;
var De = C(Ee), Oe = {
	name: "sprout",
	size: 24,
	node: [
		["path", {
			d: "M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3",
			key: "139s4v"
		}],
		["path", {
			d: "M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4",
			key: "1dlkgp"
		}],
		["path", {
			d: "M5 21h14",
			key: "11awu3"
		}]
	]
};
Oe.node;
var ke = C(Oe), Ae = {
	name: "square",
	size: 24,
	node: [["rect", {
		width: "18",
		height: "18",
		x: "3",
		y: "3",
		rx: "2",
		key: "afitv7"
	}]]
};
Ae.node;
var je = C(Ae), Me = {
	name: "sun",
	size: 24,
	node: [
		["circle", {
			cx: "12",
			cy: "12",
			r: "4",
			key: "4exip2"
		}],
		["path", {
			d: "M12 2v2",
			key: "tus03m"
		}],
		["path", {
			d: "M12 20v2",
			key: "1lh1kg"
		}],
		["path", {
			d: "m4.93 4.93 1.41 1.41",
			key: "149t6j"
		}],
		["path", {
			d: "m17.66 17.66 1.41 1.41",
			key: "ptbguv"
		}],
		["path", {
			d: "M2 12h2",
			key: "1t8f8n"
		}],
		["path", {
			d: "M20 12h2",
			key: "1q8mjw"
		}],
		["path", {
			d: "m6.34 17.66-1.41 1.41",
			key: "1m8zz5"
		}],
		["path", {
			d: "m19.07 4.93-1.41 1.41",
			key: "1shlcs"
		}]
	]
};
Me.node;
var Ne = C(Me), Pe = {
	name: "trash",
	size: 24,
	node: [
		["path", {
			d: "M10 11v6",
			key: "nco0om"
		}],
		["path", {
			d: "M14 11v6",
			key: "outv1u"
		}],
		["path", {
			d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",
			key: "miytrc"
		}],
		["path", {
			d: "M3 6h18",
			key: "d0wm0j"
		}],
		["path", {
			d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
			key: "e791ji"
		}]
	],
	aliases: ["trash-2"]
};
Pe.node;
var Fe = C(Pe), Ie = {
	name: "x",
	size: 24,
	node: [["path", {
		d: "M18 6 6 18",
		key: "1bl5f8"
	}], ["path", {
		d: "m6 6 12 12",
		key: "d8bk6v"
	}]]
};
Ie.node;
var Le = C(Ie), Re = {
	name: "zoom-in",
	size: 24,
	node: [
		["circle", {
			cx: "11",
			cy: "11",
			r: "8",
			key: "4ej97u"
		}],
		["line", {
			x1: "21",
			x2: "16.65",
			y1: "21",
			y2: "16.65",
			key: "13gj7c"
		}],
		["line", {
			x1: "11",
			x2: "11",
			y1: "8",
			y2: "14",
			key: "1vmskp"
		}],
		["line", {
			x1: "8",
			x2: "14",
			y1: "11",
			y2: "11",
			key: "durymu"
		}]
	]
};
Re.node;
var ze = C(Re), Be = {
	name: "zoom-out",
	size: 24,
	node: [
		["circle", {
			cx: "11",
			cy: "11",
			r: "8",
			key: "4ej97u"
		}],
		["line", {
			x1: "21",
			x2: "16.65",
			y1: "21",
			y2: "16.65",
			key: "13gj7c"
		}],
		["line", {
			x1: "8",
			x2: "14",
			y1: "11",
			y2: "11",
			key: "durymu"
		}]
	]
};
Be.node;
var Ve = C(Be), He = /* @__PURE__ */ e(((e) => {
	var t = Symbol.for("react.transitional.element"), n = Symbol.for("react.fragment");
	function r(e, n, r) {
		var i = null;
		if (r !== void 0 && (i = "" + r), n.key !== void 0 && (i = "" + n.key), "key" in n) for (var a in r = {}, n) a !== "key" && (r[a] = n[a]);
		else r = n;
		return n = r.ref, {
			$$typeof: t,
			type: e,
			key: i,
			ref: n === void 0 ? null : n,
			props: r
		};
	}
	e.Fragment = n, e.jsx = r, e.jsxs = r;
})), Ue = /* @__PURE__ */ e(((e, t) => {
	t.exports = He();
})), We = c(), I = Ue();
function Ge({ t: e, activeView: t, onSelectView: n, floors: r, activeFloorId: i, onSelectFloor: a, onAddFloor: o, onRenameFloor: s, onDeleteFloor: c, activeFloorFlowers: l, flowerStatuses: u, isDevMode: d, theme: f, onToggleTheme: p, language: m, onToggleLanguage: h }) {
	let [g, _] = (0, y.useState)(!1), [v, b] = (0, y.useState)(""), x = r.find((e) => e.id === i) ?? null, S = 0, C = 0, w = 0;
	for (let e of l) {
		let t = u[e.id]?.state ?? "unknown";
		t === "overdue" ? S += 1 : t === "due_soon" ? C += 1 : t === "ok" && (w += 1);
	}
	let E = () => {
		x && (b(x.name), _(!0));
	}, D = () => {
		x && v.trim() && s(x.id, v.trim()), _(!1);
	};
	return /* @__PURE__ */ (0, I.jsxs)("header", {
		className: "fm-topbar",
		children: [/* @__PURE__ */ (0, I.jsxs)("div", {
			className: "fm-topbar-group",
			children: [/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-brand",
				children: [
					/* @__PURE__ */ (0, I.jsx)("span", {
						className: "fm-brand-icon",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, I.jsx)(re, { size: 20 })
					}),
					/* @__PURE__ */ (0, I.jsx)("span", { children: e("app.title") }),
					d && /* @__PURE__ */ (0, I.jsx)("span", {
						className: "fm-dev-badge",
						children: e("app.devBadge")
					})
				]
			}), /* @__PURE__ */ (0, I.jsxs)("nav", {
				className: "fm-tabs",
				role: "tablist",
				"aria-label": e("app.title"),
				children: [
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						role: "tab",
						className: "fm-tab",
						"aria-selected": t === "editor",
						onClick: () => n("editor"),
						children: [/* @__PURE__ */ (0, I.jsx)(be, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("views.editor") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						role: "tab",
						className: "fm-tab",
						"aria-selected": t === "3d",
						onClick: () => n("3d"),
						children: [/* @__PURE__ */ (0, I.jsx)(T, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("views.3d") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						role: "tab",
						className: "fm-tab",
						"aria-selected": t === "pixel",
						onClick: () => n("pixel"),
						children: [/* @__PURE__ */ (0, I.jsx)(ie, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("views.pixel") })]
					})
				]
			})]
		}), /* @__PURE__ */ (0, I.jsxs)("div", {
			className: "fm-topbar-group",
			children: [
				/* @__PURE__ */ (0, I.jsxs)("div", {
					className: "fm-floor-picker",
					children: [/* @__PURE__ */ (0, I.jsx)(ce, {
						size: 15,
						"aria-hidden": "true"
					}), g && x ? /* @__PURE__ */ (0, I.jsxs)("form", {
						className: "fm-inline-form",
						onSubmit: (e) => {
							e.preventDefault(), D();
						},
						children: [
							/* @__PURE__ */ (0, I.jsx)("input", {
								type: "text",
								className: "fm-input fm-input-compact",
								value: v,
								onChange: (e) => b(e.target.value),
								"aria-label": e("floors.rename"),
								autoFocus: !0
							}),
							/* @__PURE__ */ (0, I.jsx)("button", {
								type: "submit",
								className: "fm-btn fm-btn-icon",
								title: e("floors.saveName"),
								"aria-label": e("floors.saveName"),
								children: /* @__PURE__ */ (0, I.jsx)(ee, {
									size: 14,
									"aria-hidden": "true"
								})
							}),
							/* @__PURE__ */ (0, I.jsx)("button", {
								type: "button",
								className: "fm-btn fm-btn-icon",
								onClick: () => _(!1),
								title: e("floors.cancel"),
								"aria-label": e("floors.cancel"),
								children: /* @__PURE__ */ (0, I.jsx)(Le, {
									size: 14,
									"aria-hidden": "true"
								})
							})
						]
					}) : /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [
						/* @__PURE__ */ (0, I.jsx)("select", {
							className: "fm-select",
							"aria-label": e("floors.label"),
							value: i ?? "",
							onChange: (e) => a(e.target.value),
							children: r.map((e) => /* @__PURE__ */ (0, I.jsx)("option", {
								value: e.id,
								children: e.name
							}, e.id))
						}),
						/* @__PURE__ */ (0, I.jsx)("button", {
							type: "button",
							className: "fm-btn fm-btn-icon",
							onClick: E,
							disabled: !x,
							title: e("floors.rename"),
							"aria-label": e("floors.rename"),
							children: /* @__PURE__ */ (0, I.jsx)(Se, {
								size: 13,
								"aria-hidden": "true"
							})
						}),
						/* @__PURE__ */ (0, I.jsx)("button", {
							type: "button",
							className: "fm-btn fm-btn-icon",
							onClick: () => {
								x && r.length > 1 && c(x.id);
							},
							disabled: !x || r.length <= 1,
							title: e("floors.delete"),
							"aria-label": e("floors.delete"),
							children: /* @__PURE__ */ (0, I.jsx)(Fe, {
								size: 13,
								"aria-hidden": "true"
							})
						}),
						/* @__PURE__ */ (0, I.jsxs)("button", {
							type: "button",
							className: "fm-btn",
							onClick: o,
							title: e("floors.add"),
							children: [/* @__PURE__ */ (0, I.jsx)(Ce, {
								size: 14,
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("floors.add") })]
						})
					] })]
				}),
				S > 0 && /* @__PURE__ */ (0, I.jsxs)("span", {
					className: "fm-pill fm-pill-overdue",
					children: [
						S,
						" ",
						e("status.overdue")
					]
				}),
				C > 0 && /* @__PURE__ */ (0, I.jsxs)("span", {
					className: "fm-pill fm-pill-due_soon",
					children: [
						C,
						" ",
						e("status.due_soon")
					]
				}),
				w > 0 && /* @__PURE__ */ (0, I.jsxs)("span", {
					className: "fm-pill fm-pill-ok",
					children: [
						w,
						" ",
						e("status.ok")
					]
				}),
				d && p && /* @__PURE__ */ (0, I.jsxs)("button", {
					type: "button",
					className: "fm-btn",
					onClick: p,
					"aria-label": e("theme.toggleAria"),
					children: [f === "dark" ? /* @__PURE__ */ (0, I.jsx)(Ne, {
						size: 14,
						"aria-hidden": "true"
					}) : /* @__PURE__ */ (0, I.jsx)(N, {
						size: 14,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, I.jsx)("span", { children: e(f === "dark" ? "theme.light" : "theme.dark") })]
				}),
				d && h && /* @__PURE__ */ (0, I.jsxs)("button", {
					type: "button",
					className: "fm-btn",
					onClick: h,
					"aria-label": e("lang.toggleAria"),
					children: [/* @__PURE__ */ (0, I.jsx)(se, {
						size: 14,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, I.jsx)("span", { children: m.toUpperCase() })]
				})
			]
		})]
	});
}
// src/geometry/pointInPolygon.ts
function Ke(e, t) {
	return Math.hypot(t.x - e.x, t.y - e.y);
}
function qe(e, t, n) {
	let r = n.x - t.x, i = n.y - t.y, a = r * r + i * i;
	if (a === 0) return {
		distance: Math.hypot(e.x - t.x, e.y - t.y),
		t: 0,
		closest: {
			x: t.x,
			y: t.y
		}
	};
	let o = ((e.x - t.x) * r + (e.y - t.y) * i) / a, s = Math.max(0, Math.min(1, o)), c = {
		x: t.x + s * r,
		y: t.y + s * i
	};
	return {
		distance: Math.hypot(e.x - c.x, e.y - c.y),
		t: s,
		closest: c
	};
}
function Je(e, t) {
	let n = t.length;
	if (n < 3) return !1;
	let r = !1;
	for (let i = 0, a = n - 1; i < n; a = i++) {
		let n = t[i], o = t[a];
		n.y > e.y != o.y > e.y && e.x < (o.x - n.x) * (e.y - n.y) / (o.y - n.y) + n.x && (r = !r);
	}
	return r;
}
function Ye(e) {
	let t = e.length;
	if (t < 3) return 0;
	let n = 0;
	for (let r = 0; r < t; r++) {
		let i = e[r], a = e[(r + 1) % t];
		n += i.x * a.y - a.x * i.y;
	}
	return n / 2;
}
function Xe(e) {
	return Math.abs(Ye(e));
}
function Ze(e) {
	let t = e.length;
	if (t === 0) return {
		x: 0,
		y: 0
	};
	let n = Ye(e);
	if (Math.abs(n) < 1e-9) {
		let n = 0, r = 0;
		for (let t of e) n += t.x, r += t.y;
		return {
			x: n / t,
			y: r / t
		};
	}
	let r = 0, i = 0;
	for (let n = 0; n < t; n++) {
		let a = e[n], o = e[(n + 1) % t], s = a.x * o.y - o.x * a.y;
		r += (a.x + o.x) * s, i += (a.y + o.y) * s;
	}
	let a = 1 / (6 * n);
	return {
		x: r * a,
		y: i * a
	};
}
function Qe(e) {
	let t = 1e400, n = 1e400, r = -1e400, i = -1e400;
	for (let a of e) a.x < t && (t = a.x), a.y < n && (n = a.y), a.x > r && (r = a.x), a.y > i && (i = a.y);
	return {
		minX: t,
		minY: n,
		maxX: r,
		maxY: i
	};
}
function $e(e, t) {
	let n = [];
	for (let r of e.vertex_ids) {
		let e = t[r];
		if (!e) return [];
		n.push({
			x: e.x,
			y: e.y
		});
	}
	return n;
}
function et(e, t) {
	if (e.length < 3 || t.length < 3) return 0;
	let n = Qe(e), r = Qe(t), i = Math.max(n.minX, r.minX), a = Math.max(n.minY, r.minY), o = Math.min(n.maxX, r.maxX), s = Math.min(n.maxY, r.maxY);
	if (o <= i || s <= a) return 0;
	let c = Math.min(n.minX, r.minX), l = Math.min(n.minY, r.minY), u = Math.max(n.maxX, r.maxX), d = Math.max(n.maxY, r.maxY), f = (u - c) / 12, p = (d - l) / 12, m = 0, h = 0;
	for (let n = 0; n < 12; n++) {
		let r = c + (n + .5) * f;
		for (let n = 0; n < 12; n++) {
			let i = l + (n + .5) * p, a = Je({
				x: r,
				y: i
			}, e), o = Je({
				x: r,
				y: i
			}, t);
			a && o && (m += 1), (a || o) && (h += 1);
		}
	}
	let g = h > 0 ? m / h : 0, _ = Ze(e), v = Ze(t), y = (Je(_, t) ? .15 : 0) + (Je(v, e) ? .15 : 0);
	return Math.min(1, g + y);
}
// src/api/status.ts
var tt = .35, nt = .02, rt = 1e-6, it = .01;
function L(e) {
	return Math.round(e * 1e3) / 1e3;
}
function at(e, t) {
	let n = Object.keys(t).length + 1;
	for (; t[`${e}_${n}`] !== void 0;) n += 1;
	return `${e}_${n}`;
}
function ot(e, t) {
	return e < t ? `${e}|${t}` : `${t}|${e}`;
}
function st(e, t, n, r) {
	let i = t.x - e.x, a = t.y - e.y, o = r.x - n.x, s = r.y - n.y, c = i * s - a * o;
	if (Math.abs(c) < rt) return null;
	let l = n.x - e.x, u = n.y - e.y, d = (l * s - u * o) / c, f = (l * a - u * i) / c, p = 1e-4;
	return d > p && d < .9999 && f > p && f < .9999 ? {
		x: L(e.x + d * i),
		y: L(e.y + d * a)
	} : null;
}
function ct(e, t, n = nt) {
	let r = {};
	for (let [t, n] of Object.entries(e)) {
		let e = n.id || t;
		r[e] = {
			id: e,
			x: L(n.x),
			y: L(n.y)
		};
	}
	let i = Object.values(t).map((e) => ({ ...e }));
	(() => {
		let e = Object.keys(r), t = /* @__PURE__ */ new Map(), a = [];
		for (let i of e) {
			let e = r[i], o = null;
			for (let t of a) if (Ke(e, r[t]) <= n) {
				o = t;
				break;
			}
			o ? (t.set(i, o), delete r[i]) : (t.set(i, i), a.push(i));
		}
		i = i.map((e) => ({
			...e,
			start_vertex_id: t.get(e.start_vertex_id) ?? e.start_vertex_id,
			end_vertex_id: t.get(e.end_vertex_id) ?? e.end_vertex_id
		})).filter((e) => r[e.start_vertex_id] !== void 0 && r[e.end_vertex_id] !== void 0 && e.start_vertex_id !== e.end_vertex_id);
	})();
	let a = i.length;
	for (let e = 0; e < a; e++) {
		let t = i[e], o = r[t.start_vertex_id], s = r[t.end_vertex_id];
		if (o && s) for (let c = e + 1; c < a; c++) {
			let e = i[c];
			if (t.start_vertex_id === e.start_vertex_id || t.start_vertex_id === e.end_vertex_id || t.end_vertex_id === e.start_vertex_id || t.end_vertex_id === e.end_vertex_id) continue;
			let a = r[e.start_vertex_id], l = r[e.end_vertex_id];
			if (!a || !l) continue;
			let u = st(o, s, a, l);
			if (u) {
				let e = null;
				for (let t of Object.values(r)) if (Ke(t, u) <= n) {
					e = t.id;
					break;
				}
				if (!e) {
					let e = at("v", r);
					r[e] = {
						id: e,
						x: u.x,
						y: u.y
					};
				}
			}
		}
	}
	let o = [], s = {};
	for (let e of i) s[e.id] = !0;
	for (let e of i) {
		let t = r[e.start_vertex_id], i = r[e.end_vertex_id];
		if (!t || !i) continue;
		let a = [];
		for (let o of Object.values(r)) {
			if (o.id === e.start_vertex_id || o.id === e.end_vertex_id) continue;
			let r = qe(o, t, i);
			r.distance <= n && r.t > 0 && r.t < 1 && Ke(o, t) > n && Ke(o, i) > n && a.push({
				vertexId: o.id,
				t: r.t
			});
		}
		if (a.length === 0) {
			o.push(e);
			continue;
		}
		a.sort((e, t) => e.t - t.t);
		let c = [
			e.start_vertex_id,
			...a.map((e) => e.vertexId),
			e.end_vertex_id
		];
		for (let t = 0; t < c.length - 1; t++) {
			let n = t === 0 ? e.id : at("w", s);
			s[n] = !0, o.push({
				id: n,
				start_vertex_id: c[t],
				end_vertex_id: c[t + 1],
				...e.thickness_m === void 0 ? {} : { thickness_m: L(e.thickness_m) }
			});
		}
	}
	let c = {}, l = /* @__PURE__ */ new Set();
	for (let e of o) {
		if (e.start_vertex_id === e.end_vertex_id) continue;
		let t = r[e.start_vertex_id], i = r[e.end_vertex_id];
		if (!t || !i || Ke(t, i) < n) continue;
		let a = ot(e.start_vertex_id, e.end_vertex_id);
		if (l.has(a)) continue;
		l.add(a);
		let o = e.id;
		(!o || c[o]) && (o = at("w", c)), c[o] = {
			id: o,
			start_vertex_id: e.start_vertex_id,
			end_vertex_id: e.end_vertex_id,
			...e.thickness_m === void 0 ? {} : { thickness_m: L(e.thickness_m) }
		};
	}
	let u = /* @__PURE__ */ new Set();
	for (let e of Object.values(c)) u.add(e.start_vertex_id), u.add(e.end_vertex_id);
	let d = {};
	for (let e of u) {
		let t = r[e];
		t && (d[e] = t);
	}
	return {
		vertices: d,
		walls: c
	};
}
function lt(e, t) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map();
	for (let i of Object.values(t)) {
		let t = i.start_vertex_id, a = i.end_vertex_id;
		e[t] && e[a] && t !== a && (n.set(ot(t, a), i.id), r.has(t) || r.set(t, /* @__PURE__ */ new Set()), r.has(a) || r.set(a, /* @__PURE__ */ new Set()), r.get(t).add(a), r.get(a).add(t));
	}
	let i = [];
	for (let [e, t] of r.entries()) t.size < 2 && i.push(e);
	for (; i.length > 0;) {
		let e = i.pop(), t = r.get(e);
		if (t) {
			for (let n of t) {
				let t = r.get(n);
				t && (t.delete(e), t.size === 1 && i.push(n));
			}
			r.delete(e);
		}
	}
	let a = /* @__PURE__ */ new Map(), o = [];
	for (let [t, n] of r.entries()) {
		if (n.size < 2) continue;
		let r = e[t], i = Array.from(n).sort((t, n) => {
			let i = e[t], a = e[n];
			return Math.atan2(i.y - r.y, i.x - r.x) - Math.atan2(a.y - r.y, a.x - r.x);
		});
		a.set(t, i);
		for (let e of i) o.push([t, e]);
	}
	let s = /* @__PURE__ */ new Set(), c = /* @__PURE__ */ new Set(), l = [], u = o.length + 2;
	for (let [t, r] of o) {
		let i = `${t}->${r}`;
		if (s.has(i)) continue;
		let o = [], d = [], f = t, p = r, m = !1;
		for (let e = 0; e < u; e++) {
			let e = `${f}->${p}`;
			if (s.has(e)) break;
			s.add(e), d.push(e), o.push(f);
			let n = a.get(p);
			if (!n || n.length < 2) break;
			let i = n.indexOf(f);
			if (i === -1) break;
			let c = n[(i - 1 + n.length) % n.length];
			if (f = p, p = c, f === t && p === r) {
				m = !0;
				break;
			}
		}
		if (!m || o.length < 3 || new Set(o).size !== o.length) continue;
		let h = Ye(o.map((t) => {
			let n = e[t];
			return {
				x: n.x,
				y: n.y
			};
		}));
		if (h <= .05) continue;
		let g = 0;
		for (let e = 1; e < o.length; e++) o[e] < o[g] && (g = e);
		let _ = [...o.slice(g), ...o.slice(0, g)], v = _.join(",");
		if (c.has(v)) continue;
		c.add(v);
		let y = [];
		for (let e = 0; e < _.length; e++) {
			let t = _[e], r = _[(e + 1) % _.length], i = n.get(ot(t, r));
			i && y.push(i);
		}
		l.push({
			vertex_ids: _,
			wall_ids: y,
			polygon: _.map((t) => ({
				x: e[t].x,
				y: e[t].y
			})),
			area_m2: Math.round(h * 1e3) / 1e3
		});
	}
	return l;
}
function ut(e, t, n) {
	let r = Object.values(t).map((e) => ({
		room: e,
		polygon: $e(e, n)
	})).filter((e) => e.polygon.length >= 3), i = [];
	for (let t = 0; t < e.length; t++) {
		let n = e[t];
		for (let e of r) {
			let r = et(n.polygon, e.polygon);
			r > .1 && i.push({
				newIdx: t,
				prevRoom: e.room,
				score: r
			});
		}
	}
	i.sort((e, t) => t.score - e.score);
	let a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Set();
	for (let e of i) a.has(e.newIdx) || o.has(e.prevRoom.id) || (a.set(e.newIdx, e.prevRoom), o.add(e.prevRoom.id));
	let s = {};
	for (let t = 0; t < e.length; t++) {
		let n = e[t], r = a.get(t);
		r && (s[r.id] = {
			id: r.id,
			name: r.name,
			vertex_ids: n.vertex_ids,
			wall_ids: n.wall_ids,
			...r.floor_color === void 0 ? {} : { floor_color: r.floor_color }
		});
	}
	for (let t = 0; t < e.length; t++) {
		if (a.has(t)) continue;
		let n = e[t], r = at("room", s);
		s[r] = {
			id: r,
			name: `Room ${Object.keys(s).length + 1}`,
			vertex_ids: n.vertex_ids,
			wall_ids: n.wall_ids
		};
	}
	return s;
}
function dt(e, t, n = {}, r = e) {
	let { vertices: i, walls: a } = ct(e, t);
	return {
		vertices: i,
		walls: a,
		rooms: ut(lt(i, a), n, r)
	};
}
function ft(e, t, n, r) {
	let i = {
		x: L(t.x),
		y: L(t.y)
	}, a = {
		x: L(n.x),
		y: L(n.y)
	};
	if (Ke(i, a) < .02) return e;
	let o = {};
	for (let [t, n] of Object.entries(e.vertices)) o[t] = { ...n };
	let s = {};
	for (let [t, n] of Object.entries(e.walls)) s[t] = { ...n };
	let c = at("v", o);
	o[c] = {
		id: c,
		x: i.x,
		y: i.y
	};
	let l = at("v", o);
	o[l] = {
		id: l,
		x: a.x,
		y: a.y
	};
	let u = at("w", s);
	return s[u] = {
		id: u,
		start_vertex_id: c,
		end_vertex_id: l,
		...r?.thickness_m === void 0 ? {} : { thickness_m: L(r.thickness_m) }
	}, dt(o, s, e.rooms, e.vertices);
}
function pt(e, t, n, r, i, a) {
	let o = Math.abs(L(r)), s = Math.abs(L(i));
	if (o < .02 || s < .02) return e;
	let c = L(Math.min(t, t + r)), l = L(Math.min(n, n + i)), u = L(c + o), d = L(l + s), f = new Set(Object.keys(e.rooms)), p = ft(e, {
		x: c,
		y: l
	}, {
		x: u,
		y: l
	});
	if (p = ft(p, {
		x: u,
		y: l
	}, {
		x: u,
		y: d
	}), p = ft(p, {
		x: u,
		y: d
	}, {
		x: c,
		y: d
	}), p = ft(p, {
		x: c,
		y: d
	}, {
		x: c,
		y: l
	}), a && a.trim()) {
		let e = a.trim(), t = Object.values(p.rooms).filter((e) => !f.has(e.id));
		if (t.length === 1) {
			let n = t[0];
			p = {
				...p,
				rooms: {
					...p.rooms,
					[n.id]: {
						...n,
						name: e
					}
				}
			};
		}
	}
	return p;
}
function mt(e, t) {
	let n = e.walls[t];
	if (!n) return null;
	let r = e.vertices[n.start_vertex_id], i = e.vertices[n.end_vertex_id];
	return !r || !i ? null : L(Ke(r, i));
}
function ht(e, t, n) {
	let r = t.x - e.x, i = t.y - e.y, a = Math.hypot(r, i), o = a > 1e-9 ? r / a : 1, s = a > 1e-9 ? i / a : 0;
	return {
		x: L(e.x + o * n),
		y: L(e.y + s * n)
	};
}
function gt(e, t, n, r) {
	let i = e.walls[t];
	if (!i || !Number.isFinite(n) || n < .02) return e;
	let a = e.vertices[i.start_vertex_id], o = e.vertices[i.end_vertex_id];
	if (!a || !o) return e;
	let s = Ke(a, o);
	if (s < 1e-6) return e;
	let c = (o.x - a.x) / s, l = (o.y - a.y) / s, u = n - s, d = r?.anchor ?? "start", f = r?.keepRectangleAligned ?? !0, p = {};
	for (let [t, n] of Object.entries(e.vertices)) p[t] = { ...n };
	let m = null, h = 0, g = 0;
	if (d === "start") h = c * u, g = l * u, m = i.end_vertex_id, p[m] = {
		id: m,
		x: L(o.x + h),
		y: L(o.y + g)
	};
	else if (d === "end") h = -c * u, g = -l * u, m = i.start_vertex_id, p[m] = {
		id: m,
		x: L(a.x + h),
		y: L(a.y + g)
	};
	else {
		let e = u / 2 * c, t = u / 2 * l;
		p[i.start_vertex_id] = {
			id: i.start_vertex_id,
			x: L(a.x - e),
			y: L(a.y - t)
		}, p[i.end_vertex_id] = {
			id: i.end_vertex_id,
			x: L(o.x + e),
			y: L(o.y + t)
		};
	}
	if (f && m) {
		let n = Math.abs(l) < it;
		if (n || Math.abs(c) < it) {
			let r = e.vertices[m];
			for (let a of Object.values(e.rooms)) if (a.vertex_ids.length === 4 && a.wall_ids.includes(t)) for (let t of a.vertex_ids) {
				if (t === i.start_vertex_id || t === i.end_vertex_id) continue;
				let a = e.vertices[t];
				a && (n ? Math.abs(a.x - r.x) < it : Math.abs(a.y - r.y) < it) && (p[t] = {
					id: t,
					x: L(a.x + h),
					y: L(a.y + g)
				});
			}
		}
	}
	return dt(p, e.walls, e.rooms, e.vertices);
}
function _t(e, t, n, r) {
	if (!e.vertices[t]) return e;
	let i = {};
	for (let [a, o] of Object.entries(e.vertices)) i[a] = a === t ? {
		id: a,
		x: L(n),
		y: L(r)
	} : { ...o };
	return dt(i, e.walls, e.rooms, e.vertices);
}
function vt(e, t) {
	if (!e.walls[t]) return e;
	let n = {};
	for (let [r, i] of Object.entries(e.walls)) r !== t && (n[r] = { ...i });
	return dt(e.vertices, n, e.rooms, e.vertices);
}
function yt(e, t, n) {
	let r = e.rooms[t], i = n.trim();
	return !r || !i ? e : {
		...e,
		rooms: {
			...e.rooms,
			[t]: {
				...r,
				name: i
			}
		}
	};
}
// src/components/editor/EditorToolbar.tsx
function bt({ t: e, activeTool: t, onSelectTool: n, gridSnap: r, onToggleGridSnap: i, zoom: a, onZoomIn: o, onZoomOut: s, onFitView: c, typedLengthBuffer: l }) {
	let u = t === "room" ? "editor.hintRoom" : t === "wall" ? "editor.hintWall" : t === "flower" ? "editor.hintFlower" : "editor.hintSelect";
	return /* @__PURE__ */ (0, I.jsxs)("div", {
		className: "fm-editor-toolbar",
		children: [
			/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-toolbar-group",
				role: "toolbar",
				"aria-label": e("views.editor"),
				children: [
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: `fm-btn ${t === "select" ? "fm-btn-primary" : ""}`,
						"aria-pressed": t === "select",
						onClick: () => n("select"),
						children: [/* @__PURE__ */ (0, I.jsx)(ve, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("editor.toolSelect") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: `fm-btn ${t === "room" ? "fm-btn-primary" : ""}`,
						"aria-pressed": t === "room",
						onClick: () => n("room"),
						children: [/* @__PURE__ */ (0, I.jsx)(je, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("editor.toolRoom") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: `fm-btn ${t === "wall" ? "fm-btn-primary" : ""}`,
						"aria-pressed": t === "wall",
						onClick: () => n("wall"),
						children: [/* @__PURE__ */ (0, I.jsx)(be, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("editor.toolWall") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: `fm-btn ${t === "flower" ? "fm-btn-primary" : ""}`,
						"aria-pressed": t === "flower",
						onClick: () => n("flower"),
						children: [/* @__PURE__ */ (0, I.jsx)(re, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("editor.toolFlower") })]
					}),
					/* @__PURE__ */ (0, I.jsx)("span", {
						className: "fm-toolbar-divider",
						"aria-hidden": "true"
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: `fm-btn ${r ? "fm-btn-active" : ""}`,
						"aria-pressed": r,
						onClick: i,
						title: e("editor.gridSnap"),
						children: [/* @__PURE__ */ (0, I.jsx)(fe, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("editor.gridSnap") })]
					})
				]
			}),
			/* @__PURE__ */ (0, I.jsx)("div", {
				className: "fm-toolbar-hint",
				children: l ? /* @__PURE__ */ (0, I.jsx)("span", {
					className: "fm-live-length-badge",
					children: e("editor.liveLength", { value: l })
				}) : /* @__PURE__ */ (0, I.jsx)("span", { children: e(u) })
			}),
			/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-toolbar-group",
				children: [
					/* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-btn fm-btn-icon",
						onClick: s,
						title: e("editor.zoomOut"),
						"aria-label": e("editor.zoomOut"),
						children: /* @__PURE__ */ (0, I.jsx)(Ve, {
							size: 14,
							"aria-hidden": "true"
						})
					}),
					/* @__PURE__ */ (0, I.jsxs)("span", {
						className: "fm-zoom-label",
						children: [Math.round(a * 100), "%"]
					}),
					/* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-btn fm-btn-icon",
						onClick: o,
						title: e("editor.zoomIn"),
						"aria-label": e("editor.zoomIn"),
						children: /* @__PURE__ */ (0, I.jsx)(ze, {
							size: 14,
							"aria-hidden": "true"
						})
					}),
					/* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-btn fm-btn-icon",
						onClick: c,
						title: e("editor.resetView"),
						"aria-label": e("editor.resetView"),
						children: /* @__PURE__ */ (0, I.jsx)(me, {
							size: 14,
							"aria-hidden": "true"
						})
					})
				]
			})
		]
	});
}
// src/components/editor/InspectorPanel.tsx
function xt({ t: e, floor: t, flowers: n, flowerStatuses: r, selection: i, activeTool: a, onResizeWall: o, onDeleteWall: s, onRenameRoom: c, onAddExactRoom: l, onUpdateFlower: u, onWaterFlower: d, onDeleteFlower: f, onOpenFlowerDetails: p, isDevMode: m, onResetDemo: h }) {
	let g = i?.kind === "wall" ? t.walls[i.id] : void 0, _ = i?.kind === "room" ? t.rooms[i.id] : void 0, v = i?.kind === "flower" ? n.find((e) => e.id === i.id) : void 0, b = g ? mt(t, g.id) : null, [x, S] = (0, y.useState)(""), [C, w] = (0, y.useState)(!0), [T, E] = (0, y.useState)(""), [D, O] = (0, y.useState)(""), [ee, te] = (0, y.useState)("0.35"), [k, re] = (0, y.useState)("4.0"), [A, ie] = (0, y.useState)("3.5"), [ae, j] = (0, y.useState)("");
	(0, y.useEffect)(() => {
		b !== null && S(b.toFixed(2));
	}, [g?.id, b]), (0, y.useEffect)(() => {
		_ && E(_.name);
	}, [_?.id, _?.name]), (0, y.useEffect)(() => {
		v && (O(v.name), te(v.diameter_m.toFixed(2)));
	}, [
		v?.id,
		v?.name,
		v?.diameter_m
	]);
	let se = Object.keys(t.rooms).length, M = Object.keys(t.walls).length;
	return /* @__PURE__ */ (0, I.jsxs)("aside", {
		className: "fm-inspector",
		"aria-label": e("inspector.title"),
		children: [
			/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-inspector-section",
				children: [/* @__PURE__ */ (0, I.jsx)("div", {
					className: "fm-inspector-heading",
					children: e("inspector.floorStats")
				}), /* @__PURE__ */ (0, I.jsxs)("div", {
					className: "fm-inspector-stats",
					children: [
						/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("strong", { children: se }), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.rooms") })] }),
						/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("strong", { children: M }), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.walls") })] }),
						/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("strong", { children: n.length }), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.plants") })] })
					]
				})]
			}),
			g && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-inspector-section",
				children: [
					/* @__PURE__ */ (0, I.jsx)("div", {
						className: "fm-inspector-heading",
						children: e("inspector.wallTitle")
					}),
					/* @__PURE__ */ (0, I.jsxs)("form", {
						className: "fm-inspector-form",
						onSubmit: (e) => {
							e.preventDefault();
							let t = Number.parseFloat(x);
							Number.isFinite(t) && t >= .05 && o(g.id, t, C);
						},
						children: [
							/* @__PURE__ */ (0, I.jsxs)("label", {
								className: "fm-field",
								children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.wallLength") }), /* @__PURE__ */ (0, I.jsx)("input", {
									type: "number",
									className: "fm-input",
									min: "0.05",
									max: "100",
									step: "0.05",
									value: x,
									onChange: (e) => S(e.target.value)
								})]
							}),
							/* @__PURE__ */ (0, I.jsxs)("label", {
								className: "fm-checkbox-row",
								children: [/* @__PURE__ */ (0, I.jsx)("input", {
									type: "checkbox",
									checked: C,
									onChange: (e) => w(e.target.checked)
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.keepRectAligned") })]
							}),
							/* @__PURE__ */ (0, I.jsx)("button", {
								type: "submit",
								className: "fm-btn fm-btn-primary",
								children: e("inspector.applyLength")
							})
						]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-btn fm-btn-danger",
						onClick: () => s(g.id),
						children: [/* @__PURE__ */ (0, I.jsx)(Fe, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.deleteWall") })]
					})
				]
			}),
			_ && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-inspector-section",
				children: [
					/* @__PURE__ */ (0, I.jsx)("div", {
						className: "fm-inspector-heading",
						children: e("inspector.roomTitle")
					}),
					/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-kv",
						children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.roomArea") }), /* @__PURE__ */ (0, I.jsxs)("strong", { children: [
							Xe($e(_, t.vertices)).toFixed(2),
							" ",
							"m²"
						] })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("form", {
						className: "fm-inspector-form",
						onSubmit: (e) => {
							e.preventDefault(), T.trim() && c(_.id, T.trim());
						},
						children: [/* @__PURE__ */ (0, I.jsxs)("label", {
							className: "fm-field",
							children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.roomName") }), /* @__PURE__ */ (0, I.jsx)("input", {
								type: "text",
								className: "fm-input",
								value: T,
								onChange: (e) => E(e.target.value)
							})]
						}), /* @__PURE__ */ (0, I.jsx)("button", {
							type: "submit",
							className: "fm-btn fm-btn-primary",
							children: e("inspector.saveRoom")
						})]
					})
				]
			}),
			v && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-inspector-section",
				children: [
					/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-heading-row",
						children: [/* @__PURE__ */ (0, I.jsx)("span", {
							className: "fm-inspector-heading",
							children: e("inspector.flowerTitle")
						}), /* @__PURE__ */ (0, I.jsx)("span", {
							className: `fm-pill fm-pill-${r[v.id]?.state ?? "unknown"}`,
							children: e(`status.${r[v.id]?.state ?? "unknown"}`)
						})]
					}),
					/* @__PURE__ */ (0, I.jsx)("form", {
						className: "fm-inspector-form",
						onSubmit: (e) => {
							e.preventDefault();
							let t = D.trim();
							t && t !== v.name && u(v, { name: t });
						},
						children: /* @__PURE__ */ (0, I.jsxs)("label", {
							className: "fm-field",
							children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.flowerName") }), /* @__PURE__ */ (0, I.jsx)("input", {
								type: "text",
								className: "fm-input",
								value: D,
								onChange: (e) => O(e.target.value),
								onBlur: () => {
									let e = D.trim();
									e && e !== v.name && u(v, { name: e });
								}
							})]
						})
					}),
					v.species && /* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-kv",
						children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.flowerSpecies") }), /* @__PURE__ */ (0, I.jsx)("strong", { children: v.species })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-kv",
						children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.flowerRoom") }), /* @__PURE__ */ (0, I.jsx)("strong", { children: v.room_id && t.rooms[v.room_id] ? t.rooms[v.room_id]?.name : e("summary.unassigned") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-kv",
						children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.flowerPosition") }), /* @__PURE__ */ (0, I.jsxs)("strong", { children: [
							v.x.toFixed(2),
							", ",
							v.y.toFixed(2),
							" m"
						] })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("label", {
						className: "fm-field",
						children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.flowerDiameter") }), /* @__PURE__ */ (0, I.jsxs)("div", {
							className: "fm-range-row",
							children: [/* @__PURE__ */ (0, I.jsx)("input", {
								type: "range",
								min: "0.1",
								max: "2.0",
								step: "0.05",
								value: v.diameter_m,
								onChange: (e) => {
									let t = Number.parseFloat(e.target.value);
									Number.isFinite(t) && (te(t.toFixed(2)), u(v, { diameter_m: t }));
								}
							}), /* @__PURE__ */ (0, I.jsx)("input", {
								type: "number",
								className: "fm-input fm-input-num",
								min: "0.05",
								max: "5.0",
								step: "0.05",
								value: ee,
								onChange: (e) => {
									te(e.target.value);
									let t = Number.parseFloat(e.target.value);
									Number.isFinite(t) && t >= .05 && t <= 5 && u(v, { diameter_m: t });
								}
							})]
						})]
					}),
					/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-inspector-actions",
						children: [
							p && /* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn",
								onClick: () => p(v.id),
								children: [/* @__PURE__ */ (0, I.jsx)(oe, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.showDetails") })]
							}),
							/* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn fm-btn-primary",
								onClick: () => d(v.id),
								children: [/* @__PURE__ */ (0, I.jsx)(ne, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.waterNow") })]
							}),
							/* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn fm-btn-danger",
								onClick: () => f(v.id),
								children: [/* @__PURE__ */ (0, I.jsx)(Fe, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.deleteFlower") })]
							})
						]
					})
				]
			}),
			(!i || a === "room") && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-inspector-section",
				children: [
					/* @__PURE__ */ (0, I.jsx)("div", {
						className: "fm-inspector-heading",
						children: e("inspector.quickRoomTitle")
					}),
					!i && /* @__PURE__ */ (0, I.jsx)("p", {
						className: "fm-inspector-muted",
						children: e("inspector.nothingSelected")
					}),
					/* @__PURE__ */ (0, I.jsxs)("form", {
						className: "fm-inspector-form",
						onSubmit: (e) => {
							e.preventDefault();
							let t = Number.parseFloat(k), n = Number.parseFloat(A);
							Number.isFinite(t) && Number.isFinite(n) && t >= .2 && n >= .2 && (l(t, n, ae.trim()), j(""));
						},
						children: [
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-field-row",
								children: [/* @__PURE__ */ (0, I.jsxs)("label", {
									className: "fm-field",
									children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.widthM") }), /* @__PURE__ */ (0, I.jsx)("input", {
										type: "number",
										className: "fm-input",
										min: "0.2",
										max: "50",
										step: "0.1",
										value: k,
										onChange: (e) => re(e.target.value)
									})]
								}), /* @__PURE__ */ (0, I.jsxs)("label", {
									className: "fm-field",
									children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.depthM") }), /* @__PURE__ */ (0, I.jsx)("input", {
										type: "number",
										className: "fm-input",
										min: "0.2",
										max: "50",
										step: "0.1",
										value: A,
										onChange: (e) => ie(e.target.value)
									})]
								})]
							}),
							/* @__PURE__ */ (0, I.jsxs)("label", {
								className: "fm-field",
								children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.optionalName") }), /* @__PURE__ */ (0, I.jsx)("input", {
									type: "text",
									className: "fm-input",
									value: ae,
									onChange: (e) => j(e.target.value)
								})]
							}),
							/* @__PURE__ */ (0, I.jsxs)("button", {
								type: "submit",
								className: "fm-btn fm-btn-primary",
								children: [/* @__PURE__ */ (0, I.jsx)(Ce, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.placeRoom") })]
							})
						]
					})
				]
			}),
			m && h && /* @__PURE__ */ (0, I.jsx)("div", {
				className: "fm-inspector-section fm-inspector-footer",
				children: /* @__PURE__ */ (0, I.jsxs)("button", {
					type: "button",
					className: "fm-btn",
					onClick: h,
					children: [/* @__PURE__ */ (0, I.jsx)(Te, {
						size: 14,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.resetDemo") })]
				})
			})
		]
	});
}
// src/components/editor/FloorplanEditor2D.tsx
var St = 80, Ct = .25, wt = 4, Tt = 12;
function Et(e) {
	return Math.max(Ct, Math.min(wt, e));
}
function Dt(e, t, n) {
	if (!t) return L(e);
	let r = n ? .01 : .1;
	return L(Math.round(e / r) * r);
}
function Ot(e) {
	return e === "overdue" ? "var(--fm-status-overdue)" : e === "due_soon" ? "var(--fm-status-due)" : e === "ok" ? "var(--fm-status-ok)" : "var(--fm-status-unknown)";
}
function kt({ t: e, floor: t, flowers: n, flowerStatuses: r, onSaveFloorplan: i, onUpsertFlower: a, onDeleteFlower: o, onWaterFlower: s, onOpenFlowerMenu: c, onOpenFlowerDetails: l, isDevMode: u, onResetDemo: d }) {
	let f = (0, y.useRef)(null), [p, m] = (0, y.useState)({
		width: 900,
		height: 600
	}), [h, g] = (0, y.useState)(1), [_, v] = (0, y.useState)({
		x: 80,
		y: 60
	}), [b, x] = (0, y.useState)("select"), [S, C] = (0, y.useState)(!0), [w, T] = (0, y.useState)(null), [E, D] = (0, y.useState)(null), [O, ee] = (0, y.useState)(null), [te, ne] = (0, y.useState)(""), [k, re] = (0, y.useState)(null), [A, ie] = (0, y.useState)(null), [ae, oe] = (0, y.useState)(null), [j, se] = (0, y.useState)(null), M = St * h, ce = (0, y.useCallback)((e, t) => ({
		x: e * M + _.x,
		y: t * M + _.y
	}), [M, _]), le = (0, y.useCallback)((e, t) => ({
		x: (e - _.x) / M,
		y: (t - _.y) / M
	}), [M, _]), ue = (0, y.useCallback)(() => {
		let e = Object.values(t.vertices);
		if (e.length === 0) {
			g(1), v({
				x: Math.round(p.width * .2),
				y: Math.round(p.height * .2)
			});
			return;
		}
		let n = 1e400, r = 1e400, i = -1e400, a = -1e400;
		for (let t of e) t.x < n && (n = t.x), t.y < r && (r = t.y), t.x > i && (i = t.x), t.y > a && (a = t.y);
		let o = Math.max(2, i - n), s = Math.max(2, a - r), c = Math.max(200, p.width - 144), l = Math.max(200, p.height - 144), u = Et(Math.min(c / (o * St), l / (s * St), 1.35)), d = St * u, f = (n + i) / 2, m = (r + a) / 2;
		g(u), v({
			x: p.width / 2 - f * d,
			y: p.height / 2 - m * d
		});
	}, [
		t.vertices,
		p.width,
		p.height
	]);
	(0, y.useEffect)(() => {
		let e = f.current;
		if (!e || typeof ResizeObserver > "u") return;
		let t = new ResizeObserver((e) => {
			let t = e[0]?.contentRect;
			t && t.width > 0 && t.height > 0 && m({
				width: t.width,
				height: t.height
			});
		});
		return t.observe(e), () => t.disconnect();
	}, []);
	let de = (0, y.useRef)(null);
	(0, y.useEffect)(() => {
		de.current !== t.id && (de.current = t.id, T(null), D(null), ne(""), re(null), ue());
	}, [t.id, ue]);
	let fe = (0, y.useCallback)((e) => {
		i({
			floor_id: t.id,
			vertices: e.vertices,
			walls: e.walls,
			rooms: e.rooms
		});
	}, [t.id, i]), pe = (0, y.useCallback)((e, n, r, i) => {
		let a = f.current?.getBoundingClientRect(), o = a ? e - a.left : e, s = a ? n - a.top : n, c = le(o, s), l = null, u = Tt;
		for (let e of Object.values(t.vertices)) {
			if (e.id === i) continue;
			let t = ce(e.x, e.y), n = Math.hypot(t.x - o, t.y - s);
			n <= u && (u = n, l = {
				x: e.x,
				y: e.y
			});
		}
		return l || {
			x: Dt(c.x, S, r),
			y: Dt(c.y, S, r)
		};
	}, [
		t.vertices,
		S,
		le,
		ce
	]);
	(0, y.useEffect)(() => {
		let e = (e) => {
			let n = e.target;
			if (!n || n.tagName !== "INPUT" && n.tagName !== "TEXTAREA" && n.tagName !== "SELECT") {
				if (e.key === "Escape") D(null), ne(""), re(null), T(null);
				else {
					if (b === "wall" && E) {
						if (/^[0-9.]$/.test(e.key)) {
							if (e.key === "." && te.includes(".")) return;
							e.preventDefault(), ne((t) => t + e.key);
							return;
						}
						if (e.key === "Backspace" && te.length > 0) {
							e.preventDefault(), ne((e) => e.slice(0, -1));
							return;
						}
						if (e.key === "Enter" && te.length > 0) {
							e.preventDefault();
							let n = Number.parseFloat(te);
							if (Number.isFinite(n) && n >= .05) {
								let e = ht(E, O ?? {
									x: E.x + 1,
									y: E.y
								}, n), r = ft(t, E, e);
								fe(r), D(e);
							}
							ne("");
							return;
						}
					}
					(e.key === "Delete" || e.key === "Backspace") && w && (w.kind === "wall" ? (fe(vt(t, w.id)), T(null)) : w.kind === "flower" && (o(w.id), T(null)));
				}
			}
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [
		b,
		E,
		te,
		O,
		t,
		fe,
		w,
		o
	]);
	let me = (e) => {
		e.preventDefault();
		let t = f.current?.getBoundingClientRect();
		if (!t) return;
		let n = e.clientX - t.left, r = e.clientY - t.top, i = le(n, r), a = e.deltaY < 0 ? 1.12 : 1 / 1.12, o = Et(h * a), s = St * o;
		g(o), v({
			x: n - i.x * s,
			y: r - i.y * s
		});
	}, he = (r) => {
		let i = f.current?.getBoundingClientRect();
		if (!i) return;
		let o = r.clientX - i.left, s = r.clientY - i.top;
		if (r.button === 1) {
			r.preventDefault(), ie({
				startScreenX: o,
				startScreenY: s,
				origPanX: _.x,
				origPanY: _.y
			});
			return;
		}
		if (r.button !== 0) return;
		let c = pe(r.clientX, r.clientY, r.shiftKey);
		if (b === "wall") {
			if (!E) D(c), ee(c);
			else if (Ke(E, c) >= .02) {
				let e = ft(t, E, c);
				fe(e), D(c), ne("");
			}
		} else if (b === "room") re({
			start: c,
			current: c
		});
		else if (b === "flower") {
			let r = n.length + 1;
			a({
				floor_id: t.id,
				name: `${e("editor.defaultFlowerName")} ${r}`,
				x: c.x,
				y: c.y,
				diameter_m: tt
			}).then((e) => {
				e && (T({
					kind: "flower",
					id: e.id
				}), x("select"));
			});
		} else T(null), ie({
			startScreenX: o,
			startScreenY: s,
			origPanX: _.x,
			origPanY: _.y
		});
	}, ge = (e) => {
		let t = f.current?.getBoundingClientRect();
		if (!t) return;
		let n = e.clientX - t.left, r = e.clientY - t.top;
		if (A) {
			v({
				x: A.origPanX + (n - A.startScreenX),
				y: A.origPanY + (r - A.startScreenY)
			});
			return;
		}
		if (ae) {
			let t = pe(e.clientX, e.clientY, e.shiftKey);
			oe({
				...ae,
				x: t.x,
				y: t.y
			});
			return;
		}
		if (j) {
			let t = pe(e.clientX, e.clientY, e.shiftKey, j.vertexId);
			se({
				...j,
				x: t.x,
				y: t.y
			});
			return;
		}
		let i = pe(e.clientX, e.clientY, e.shiftKey);
		ee(i), k && re({
			...k,
			current: i
		});
	}, _e = (e) => {
		if (A && ie(null), k) {
			let e = Math.abs(k.current.x - k.start.x), n = Math.abs(k.current.y - k.start.y);
			if (e >= .2 && n >= .2) {
				let r = Math.min(k.start.x, k.current.x), i = Math.min(k.start.y, k.current.y);
				fe(pt(t, r, i, e, n));
			}
			re(null);
		}
		if (ae) {
			let { flower: t, x: n, y: r, startClientX: i, startClientY: o } = ae, s = Math.hypot(e.clientX - i, e.clientY - o);
			oe(null), s >= 5 && (n !== t.x || r !== t.y) ? a({
				flower_id: t.id,
				floor_id: t.floor_id,
				name: t.name,
				species: t.species,
				x: L(n),
				y: L(r),
				diameter_m: t.diameter_m,
				watering_interval_days: t.watering_interval_days,
				due_soon_hours: t.due_soon_hours,
				moisture_entity_id: t.moisture_entity_id,
				moisture_low_threshold: t.moisture_low_threshold,
				care_info: t.care_info
			}) : s < 5 && c(t.id, {
				x: e.clientX,
				y: e.clientY
			});
		}
		if (j) {
			let { vertexId: e, x: n, y: r } = j;
			se(null);
			let i = t.vertices[e];
			i && (i.x !== n || i.y !== r) && fe(_t(t, e, n, r));
		}
	}, N = (0, y.useMemo)(() => {
		let e = le(0, 0), t = le(p.width, p.height), n = h >= .7 ? .2 : .5, r = Math.floor(e.x) - 1, i = Math.ceil(t.x) + 1, a = Math.floor(e.y) - 1, o = Math.ceil(t.y) + 1, s = [], c = [];
		for (let e = r; e <= i; e = Math.round((e + n) * 100) / 100) {
			let t = Math.abs(e - Math.round(e)) < 1e-4;
			s.push({
				x: e,
				screenX: e * M + _.x,
				major: t
			});
		}
		for (let e = a; e <= o; e = Math.round((e + n) * 100) / 100) {
			let t = Math.abs(e - Math.round(e)) < 1e-4;
			c.push({
				y: e,
				screenY: e * M + _.y,
				major: t
			});
		}
		return {
			verticals: s,
			horizontals: c
		};
	}, [
		le,
		p.width,
		p.height,
		h,
		M,
		_.x,
		_.y
	]), P = (e, n, r) => {
		let i = Object.values(t.vertices), a = 0, o = 0;
		i.length > 0 && (a = Math.max(...i.map((e) => e.x)), o = Math.min(...i.map((e) => e.y))), fe(pt(t, a, o, e, n, r || void 0));
	}, ve = (e, t) => {
		a({
			flower_id: e.id,
			floor_id: e.floor_id,
			name: t.name ?? e.name,
			species: e.species,
			x: e.x,
			y: e.y,
			diameter_m: t.diameter_m ?? e.diameter_m,
			watering_interval_days: e.watering_interval_days,
			due_soon_hours: e.due_soon_hours,
			moisture_entity_id: e.moisture_entity_id,
			moisture_low_threshold: e.moisture_low_threshold,
			care_info: e.care_info
		});
	}, ye = (0, y.useMemo)(() => j ? {
		...t.vertices,
		[j.vertexId]: {
			id: j.vertexId,
			x: j.x,
			y: j.y
		}
	} : t.vertices, [t.vertices, j]);
	return /* @__PURE__ */ (0, I.jsxs)("div", {
		className: "fm-editor-shell",
		children: [/* @__PURE__ */ (0, I.jsx)(bt, {
			t: e,
			activeTool: b,
			onSelectTool: (e) => {
				x(e), D(null), ne(""), re(null);
			},
			gridSnap: S,
			onToggleGridSnap: () => C((e) => !e),
			zoom: h,
			onZoomIn: () => g((e) => Et(e * 1.2)),
			onZoomOut: () => g((e) => Et(e / 1.2)),
			onFitView: ue,
			typedLengthBuffer: te
		}), /* @__PURE__ */ (0, I.jsxs)("div", {
			className: "fm-editor-workspace",
			children: [/* @__PURE__ */ (0, I.jsx)("div", {
				className: "fm-canvas-wrap",
				children: /* @__PURE__ */ (0, I.jsxs)("svg", {
					ref: f,
					className: `fm-canvas fm-cursor-${b}`,
					"aria-label": e("editor.canvasAria"),
					onWheel: me,
					onPointerDown: he,
					onPointerMove: ge,
					onPointerUp: _e,
					onPointerLeave: () => {
						ie(null), ee(null);
					},
					children: [
						/* @__PURE__ */ (0, I.jsxs)("g", {
							className: "fm-grid-layer",
							pointerEvents: "none",
							children: [N.verticals.map((e) => /* @__PURE__ */ (0, I.jsxs)("g", { children: [/* @__PURE__ */ (0, I.jsx)("line", {
								x1: e.screenX,
								y1: 0,
								x2: e.screenX,
								y2: p.height,
								className: e.major ? "fm-grid-major" : "fm-grid-minor"
							}), e.major && /* @__PURE__ */ (0, I.jsxs)("text", {
								x: e.screenX + 4,
								y: 14,
								className: "fm-grid-label",
								children: [e.x, "m"]
							})] }, `v-${e.x}`)), N.horizontals.map((e) => /* @__PURE__ */ (0, I.jsxs)("g", { children: [/* @__PURE__ */ (0, I.jsx)("line", {
								x1: 0,
								y1: e.screenY,
								x2: p.width,
								y2: e.screenY,
								className: e.major ? "fm-grid-major" : "fm-grid-minor"
							}), e.major && /* @__PURE__ */ (0, I.jsxs)("text", {
								x: 6,
								y: e.screenY - 4,
								className: "fm-grid-label",
								children: [e.y, "m"]
							})] }, `h-${e.y}`))]
						}),
						/* @__PURE__ */ (0, I.jsx)("g", {
							className: "fm-rooms-layer",
							children: Object.values(t.rooms).map((e) => {
								let t = $e(e, ye);
								if (t.length < 3) return null;
								let n = t.map((e) => {
									let t = ce(e.x, e.y);
									return `${t.x},${t.y}`;
								}).join(" "), r = Ze(t), i = ce(r.x, r.y), a = Xe(t), o = w?.kind === "room" && w.id === e.id;
								return /* @__PURE__ */ (0, I.jsxs)("g", {
									onPointerDown: (t) => {
										b === "select" && (t.stopPropagation(), T({
											kind: "room",
											id: e.id
										}));
									},
									children: [
										/* @__PURE__ */ (0, I.jsx)("polygon", {
											points: n,
											className: `fm-room-poly ${o ? "fm-room-selected" : ""}`,
											style: e.floor_color ? { fill: e.floor_color } : void 0
										}),
										/* @__PURE__ */ (0, I.jsx)("text", {
											x: i.x,
											y: i.y - 4,
											textAnchor: "middle",
											className: "fm-room-label",
											pointerEvents: "none",
											children: e.name
										}),
										/* @__PURE__ */ (0, I.jsxs)("text", {
											x: i.x,
											y: i.y + 12,
											textAnchor: "middle",
											className: "fm-room-area-label",
											pointerEvents: "none",
											children: [a.toFixed(1), " m²"]
										})
									]
								}, e.id);
							})
						}),
						/* @__PURE__ */ (0, I.jsx)("g", {
							className: "fm-walls-layer",
							children: Object.values(t.walls).map((e) => {
								let n = ye[e.start_vertex_id], r = ye[e.end_vertex_id];
								if (!n || !r) return null;
								let i = ce(n.x, n.y), a = ce(r.x, r.y), o = Math.max(4, (e.thickness_m ?? t.wall_thickness_m) * M), s = Ke(n, r), c = (i.x + a.x) / 2, l = (i.y + a.y) / 2, u = w?.kind === "wall" && w.id === e.id;
								return /* @__PURE__ */ (0, I.jsxs)("g", {
									onPointerDown: (t) => {
										b === "select" && (t.stopPropagation(), T({
											kind: "wall",
											id: e.id
										}));
									},
									children: [/* @__PURE__ */ (0, I.jsx)("line", {
										x1: i.x,
										y1: i.y,
										x2: a.x,
										y2: a.y,
										strokeWidth: o,
										strokeLinecap: "round",
										className: `fm-wall-line ${u ? "fm-wall-selected" : ""}`
									}), s >= .4 && /* @__PURE__ */ (0, I.jsxs)("g", {
										pointerEvents: "none",
										children: [/* @__PURE__ */ (0, I.jsx)("rect", {
											x: c - 24,
											y: l - 9,
											width: 48,
											height: 18,
											rx: 4,
											className: "fm-dim-pill"
										}), /* @__PURE__ */ (0, I.jsxs)("text", {
											x: c,
											y: l + 4,
											textAnchor: "middle",
											className: "fm-dim-label",
											children: [s.toFixed(2), "m"]
										})]
									})]
								}, e.id);
							})
						}),
						/* @__PURE__ */ (0, I.jsx)("g", {
							className: "fm-vertices-layer",
							children: Object.values(ye).map((e) => {
								let t = ce(e.x, e.y);
								return /* @__PURE__ */ (0, I.jsx)("circle", {
									cx: t.x,
									cy: t.y,
									r: b === "select" ? 5 : 3.5,
									className: "fm-vertex-handle",
									onPointerDown: (t) => {
										b === "select" && (t.stopPropagation(), se({
											vertexId: e.id,
											x: e.x,
											y: e.y
										}));
									}
								}, e.id);
							})
						}),
						/* @__PURE__ */ (0, I.jsx)("g", {
							className: "fm-flowers-layer",
							children: n.map((e) => {
								let t = ae?.flower.id === e.id ? ae.x : e.x, n = ae?.flower.id === e.id ? ae.y : e.y, i = ce(t, n), a = Math.max(10, e.diameter_m / 2 * M), o = r[e.id], s = w?.kind === "flower" && w.id === e.id;
								return /* @__PURE__ */ (0, I.jsxs)("g", {
									className: "fm-flower-node",
									onPointerDown: (t) => {
										b === "select" && (t.stopPropagation(), T({
											kind: "flower",
											id: e.id
										}), oe({
											flower: e,
											x: e.x,
											y: e.y,
											startClientX: t.clientX,
											startClientY: t.clientY
										}));
									},
									children: [
										/* @__PURE__ */ (0, I.jsx)("circle", {
											cx: i.x,
											cy: i.y,
											r: a,
											className: `fm-flower-circle ${s ? "fm-flower-selected" : ""}`,
											style: { stroke: Ot(o?.state) }
										}),
										/* @__PURE__ */ (0, I.jsx)("circle", {
											cx: i.x,
											cy: i.y,
											r: Math.max(4, a * .42),
											className: "fm-flower-core",
											style: { fill: Ot(o?.state) },
											pointerEvents: "none"
										}),
										/* @__PURE__ */ (0, I.jsx)("text", {
											x: i.x,
											y: i.y + a + 13,
											textAnchor: "middle",
											className: "fm-flower-label",
											pointerEvents: "none",
											children: e.name
										})
									]
								}, e.id);
							})
						}),
						b === "wall" && E && O && /* @__PURE__ */ (0, I.jsx)("g", {
							pointerEvents: "none",
							children: (() => {
								let e = ce(E.x, E.y), t = Number.parseFloat(te), n = te && Number.isFinite(t) && t > 0 ? ht(E, O, t) : O, r = ce(n.x, n.y), i = Ke(E, n);
								return /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [
									/* @__PURE__ */ (0, I.jsx)("line", {
										x1: e.x,
										y1: e.y,
										x2: r.x,
										y2: r.y,
										className: "fm-preview-wall"
									}),
									/* @__PURE__ */ (0, I.jsx)("circle", {
										cx: e.x,
										cy: e.y,
										r: 5,
										className: "fm-preview-dot"
									}),
									/* @__PURE__ */ (0, I.jsx)("circle", {
										cx: r.x,
										cy: r.y,
										r: 5,
										className: "fm-preview-dot"
									}),
									/* @__PURE__ */ (0, I.jsxs)("text", {
										x: (e.x + r.x) / 2,
										y: (e.y + r.y) / 2 - 10,
										textAnchor: "middle",
										className: "fm-preview-label",
										children: [i.toFixed(2), " m"]
									})
								] });
							})()
						}),
						b === "room" && k && /* @__PURE__ */ (0, I.jsx)("g", {
							pointerEvents: "none",
							children: (() => {
								let e = Math.min(k.start.x, k.current.x), t = Math.min(k.start.y, k.current.y), n = Math.abs(k.current.x - k.start.x), r = Math.abs(k.current.y - k.start.y), i = ce(e, t);
								return /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [/* @__PURE__ */ (0, I.jsx)("rect", {
									x: i.x,
									y: i.y,
									width: n * M,
									height: r * M,
									className: "fm-preview-room"
								}), /* @__PURE__ */ (0, I.jsxs)("text", {
									x: i.x + n * M / 2,
									y: i.y + r * M / 2,
									textAnchor: "middle",
									className: "fm-preview-label",
									children: [
										n.toFixed(2),
										" × ",
										r.toFixed(2),
										" m"
									]
								})] });
							})()
						}),
						b === "flower" && O && /* @__PURE__ */ (0, I.jsx)("g", {
							pointerEvents: "none",
							children: (() => {
								let e = ce(O.x, O.y);
								return /* @__PURE__ */ (0, I.jsx)("circle", {
									cx: e.x,
									cy: e.y,
									r: Math.max(10, .175 * M),
									className: "fm-preview-flower"
								});
							})()
						})
					]
				})
			}), /* @__PURE__ */ (0, I.jsx)(xt, {
				t: e,
				floor: t,
				flowers: n,
				flowerStatuses: r,
				selection: w,
				activeTool: b,
				onResizeWall: (e, n, r) => {
					fe(gt(t, e, n, { keepRectangleAligned: r }));
				},
				onDeleteWall: (e) => {
					fe(vt(t, e)), T(null);
				},
				onRenameRoom: (e, n) => {
					fe(yt(t, e, n));
				},
				onAddExactRoom: P,
				onUpdateFlower: ve,
				onWaterFlower: (e) => void s(e),
				onDeleteFlower: (e) => {
					o(e), T(null);
				},
				onOpenFlowerDetails: l,
				isDevMode: u,
				onResetDemo: d
			})]
		})]
	});
}
// src/components/plant/PhotoTimeline.tsx
function At(e, t) {
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : new Intl.DateTimeFormat(t === "de" ? "de-DE" : "en-US", {
		dateStyle: "medium",
		timeStyle: "short"
	}).format(n);
}
function jt({ t: e, language: t, flowerId: n, photos: r, getPhotoUrl: i, onUploadPhoto: a, onDeletePhoto: o }) {
	let s = (0, y.useRef)(null), [c, l] = (0, y.useState)(r.length > 0 ? r[r.length - 1]?.id ?? null : null), [u, d] = (0, y.useState)(""), [f, p] = (0, y.useState)({}), [m, h] = (0, y.useState)(!1);
	(0, y.useEffect)(() => {
		r.length === 0 ? l(null) : l((e) => e && r.some((t) => t.id === e) ? e : r[r.length - 1]?.id ?? null);
	}, [r]);
	let g = r.find((e) => e.id === c) ?? (r.length > 0 ? r[r.length - 1] : void 0);
	(0, y.useEffect)(() => {
		let e = !1;
		if (!g) d("");
		else return i(g.id, "full").then((t) => {
			e || d(t);
		}), () => {
			e = !0;
		};
	}, [g?.id, i]), (0, y.useEffect)(() => {
		let e = !1;
		for (let t of r) f[t.id] || i(t.id, "thumb").then((n) => {
			!e && n && p((e) => ({
				...e,
				[t.id]: n
			}));
		});
		return () => {
			e = !0;
		};
	}, [
		r,
		i,
		f
	]);
	let _ = async (e) => {
		let t = e.target.files?.[0];
		if (e.target.value = "", t) {
			h(!0);
			try {
				await a(n, t);
			} finally {
				h(!1);
			}
		}
	}, v = [...r].reverse();
	return /* @__PURE__ */ (0, I.jsxs)("section", {
		className: "fm-drawer-section",
		children: [
			/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-drawer-section-header",
				children: [/* @__PURE__ */ (0, I.jsxs)("h3", {
					className: "fm-drawer-section-title",
					children: [e("plant.photosTitle"), r.length > 0 ? ` · ${e("plant.photoCount", { count: r.length })}` : ""]
				}), /* @__PURE__ */ (0, I.jsxs)("button", {
					type: "button",
					className: "fm-btn",
					disabled: m,
					onClick: () => s.current?.click(),
					children: [/* @__PURE__ */ (0, I.jsx)(D, {
						size: 14,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, I.jsx)("span", { children: e(m ? "plant.uploadingPhoto" : "plant.uploadPhoto") })]
				})]
			}),
			/* @__PURE__ */ (0, I.jsx)("div", {
				className: "fm-photo-hero",
				children: g && u ? /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [/* @__PURE__ */ (0, I.jsx)("img", {
					src: u,
					alt: At(g.timestamp, t)
				}), /* @__PURE__ */ (0, I.jsxs)("div", {
					className: "fm-photo-hero-overlay",
					children: [/* @__PURE__ */ (0, I.jsx)("span", {
						className: "fm-photo-date-badge",
						children: At(g.timestamp, t)
					}), /* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-icon-btn",
						title: e("plant.photoDelete"),
						"aria-label": e("plant.photoDelete"),
						onClick: () => void o(g.id),
						children: /* @__PURE__ */ (0, I.jsx)(Fe, { size: 14 })
					})]
				})] }) : /* @__PURE__ */ (0, I.jsxs)("div", {
					className: "fm-photo-hero-empty",
					children: [/* @__PURE__ */ (0, I.jsx)(D, {
						size: 24,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.photosEmpty") })]
				})
			}),
			g?.ai_health_note && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-photo-health-note",
				children: [/* @__PURE__ */ (0, I.jsx)(De, {
					size: 15,
					"aria-hidden": "true"
				}), /* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsxs)("strong", { children: [e("plant.photoHealthNote"), ": "] }), /* @__PURE__ */ (0, I.jsx)("span", { children: g.ai_health_note })] })]
			}),
			v.length > 1 && /* @__PURE__ */ (0, I.jsx)("div", {
				className: "fm-photo-strip",
				role: "list",
				children: v.map((n) => {
					let r = n.id === g?.id, i = f[n.id];
					return /* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						role: "listitem",
						className: `fm-photo-thumb ${r ? "fm-photo-thumb-active" : ""}`,
						title: At(n.timestamp, t),
						onClick: () => l(n.id),
						children: [i && /* @__PURE__ */ (0, I.jsx)("img", {
							src: i,
							alt: At(n.timestamp, t)
						}), n.ai_health_note && /* @__PURE__ */ (0, I.jsx)("span", {
							className: "fm-photo-thumb-dot",
							title: e("plant.photoHealthNote")
						})]
					}, n.id);
				})
			}),
			/* @__PURE__ */ (0, I.jsx)("input", {
				ref: s,
				type: "file",
				accept: "image/*",
				hidden: !0,
				onChange: (e) => void _(e)
			})
		]
	});
}
// src/components/plant/FlowerDetailsDrawer.tsx
function Mt(e, t) {
	let n = new Date(e);
	return Number.isNaN(n.getTime()) ? e : new Intl.DateTimeFormat(t === "de" ? "de-DE" : "en-US", {
		dateStyle: "medium",
		timeStyle: "short"
	}).format(n);
}
function Nt({ t: e, language: t, flower: n, roomName: r, status: i, aiAvailable: a, moistureSensors: o, onClose: s, onUpsertFlower: c, onWaterFlower: l, onUnwaterFlower: u, onUploadPhoto: d, onDeletePhoto: f, getPhotoUrl: p, onAskAi: m }) {
	let [h, g] = (0, y.useState)(!1), [_, v] = (0, y.useState)(n.name), [b, x] = (0, y.useState)(n.species ?? ""), [S, C] = (0, y.useState)(n.watering_interval_days === null ? "" : String(n.watering_interval_days)), [w, T] = (0, y.useState)(String(n.due_soon_hours)), [E, D] = (0, y.useState)(n.moisture_entity_id ?? ""), [O, te] = (0, y.useState)(n.moisture_low_threshold === null ? "" : String(n.moisture_low_threshold)), [k, re] = (0, y.useState)(""), [A, ie] = (0, y.useState)(!1), [ae, oe] = (0, y.useState)(null), [j, se] = (0, y.useState)(null);
	(0, y.useEffect)(() => {
		v(n.name), x(n.species ?? ""), C(n.watering_interval_days === null ? "" : String(n.watering_interval_days)), T(String(n.due_soon_hours)), D(n.moisture_entity_id ?? ""), te(n.moisture_low_threshold === null ? "" : String(n.moisture_low_threshold));
	}, [
		n.id,
		n.name,
		n.species,
		n.watering_interval_days,
		n.due_soon_hours,
		n.moisture_entity_id,
		n.moisture_low_threshold
	]), (0, y.useEffect)(() => {
		se(null), oe(null), g(!1);
	}, [n.id]), (0, y.useEffect)(() => {
		let e = (e) => {
			e.key === "Escape" && s();
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [s]);
	let M = (e) => ({
		flower_id: n.id,
		floor_id: n.floor_id,
		name: n.name,
		species: n.species ?? null,
		x: n.x,
		y: n.y,
		diameter_m: n.diameter_m,
		watering_interval_days: n.watering_interval_days,
		due_soon_hours: n.due_soon_hours,
		moisture_entity_id: n.moisture_entity_id,
		moisture_low_threshold: n.moisture_low_threshold,
		care_info: n.care_info,
		...e
	}), ce = async () => {
		let e = _.trim();
		e && (await c(M({
			name: e,
			species: b.trim() || null
		})), g(!1));
	}, le = async () => {
		let e = S.trim() ? Number.parseFloat(S) : null, t = Number.parseFloat(w), r = O.trim() ? Number.parseFloat(O) : null;
		await c(M({
			watering_interval_days: e !== null && Number.isFinite(e) && e > 0 ? e : null,
			due_soon_hours: Number.isFinite(t) && t >= 0 ? t : n.due_soon_hours,
			moisture_entity_id: E || null,
			moisture_low_threshold: r !== null && Number.isFinite(r) ? Math.max(0, Math.min(100, r)) : null
		}));
	}, de = async () => {
		ie(!0), oe(null);
		try {
			let e = await m({
				flower_id: n.id,
				language: t,
				apply_care_info: !0
			});
			se(e);
		} catch (e) {
			oe(e instanceof Error ? e.message : String(e));
		} finally {
			ie(!1);
		}
	}, fe = async (e) => {
		await c(M({
			name: e,
			species: j?.identified_species ?? n.species ?? null
		})), se((e) => e ? {
			...e,
			suggested_name: void 0
		} : null);
	}, pe = async (e) => {
		C(String(e)), await c(M({ watering_interval_days: e }));
	}, me = async () => {
		await l(n.id, k.trim() || void 0), re("");
	}, he = i?.state ?? "unknown", ge = j?.suggested_watering_interval_days ?? n.care_info?.suggested_watering_interval_days, _e = typeof ge == "number" && ge > 0 && ge !== n.watering_interval_days, N = !!j?.suggested_name && j?.suggested_name?.trim().toLowerCase() !== n.name.trim().toLowerCase(), P = [...n.watering_history].reverse();
	return /* @__PURE__ */ (0, I.jsx)("div", {
		className: "fm-drawer-backdrop",
		onClick: (e) => {
			e.target === e.currentTarget && s();
		},
		children: /* @__PURE__ */ (0, I.jsxs)("aside", {
			className: "fm-drawer",
			role: "dialog",
			"aria-modal": "true",
			"aria-label": n.name,
			children: [/* @__PURE__ */ (0, I.jsxs)("header", {
				className: "fm-drawer-header",
				children: [/* @__PURE__ */ (0, I.jsx)("div", {
					style: {
						flex: 1,
						minWidth: 0
					},
					children: h ? /* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-quickmenu-rename",
						children: [
							/* @__PURE__ */ (0, I.jsx)("input", {
								type: "text",
								className: "fm-input",
								value: _,
								autoFocus: !0,
								"aria-label": e("inspector.flowerName"),
								onChange: (e) => v(e.target.value),
								onKeyDown: (e) => {
									e.key === "Enter" && ce();
								}
							}),
							/* @__PURE__ */ (0, I.jsx)("input", {
								type: "text",
								className: "fm-input",
								value: b,
								placeholder: e("plant.speciesPlaceholder"),
								"aria-label": e("inspector.flowerSpecies"),
								onChange: (e) => x(e.target.value),
								onKeyDown: (e) => {
									e.key === "Enter" && ce();
								}
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-quickmenu-rename-actions",
								children: [/* @__PURE__ */ (0, I.jsxs)("button", {
									type: "button",
									className: "fm-btn fm-btn-primary",
									onClick: () => void ce(),
									children: [/* @__PURE__ */ (0, I.jsx)(ee, {
										size: 14,
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("floors.saveName") })]
								}), /* @__PURE__ */ (0, I.jsx)("button", {
									type: "button",
									className: "fm-btn",
									onClick: () => {
										g(!1), v(n.name), x(n.species ?? "");
									},
									children: e("floors.cancel")
								})]
							})
						]
					}) : /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [/* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-drawer-title-row",
						children: [
							/* @__PURE__ */ (0, I.jsx)("h2", {
								className: "fm-drawer-title",
								children: n.name
							}),
							/* @__PURE__ */ (0, I.jsx)("button", {
								type: "button",
								className: "fm-icon-btn",
								title: e("plant.rename"),
								"aria-label": e("plant.rename"),
								onClick: () => g(!0),
								children: /* @__PURE__ */ (0, I.jsx)(Se, { size: 14 })
							}),
							/* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn-ai",
								disabled: A || !a,
								title: e(a ? "plant.askAi" : "plant.aiUnavailable"),
								onClick: () => void de(),
								children: [A ? /* @__PURE__ */ (0, I.jsx)(ue, {
									size: 14,
									className: "fm-spin",
									"aria-hidden": "true"
								}) : /* @__PURE__ */ (0, I.jsx)(De, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e(A ? "plant.askingAi" : "plant.askAi") })]
							})
						]
					}), /* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-drawer-sub",
						children: [
							n.species && /* @__PURE__ */ (0, I.jsx)("span", { children: n.species }),
							/* @__PURE__ */ (0, I.jsxs)("span", { children: ["· ", r] }),
							/* @__PURE__ */ (0, I.jsx)("span", {
								className: `fm-pill fm-pill-${he}`,
								children: e(`status.${he}`)
							})
						]
					})] })
				}), /* @__PURE__ */ (0, I.jsx)("button", {
					type: "button",
					className: "fm-icon-btn",
					"aria-label": e("plant.closeDetails"),
					onClick: s,
					children: /* @__PURE__ */ (0, I.jsx)(Le, { size: 18 })
				})]
			}), /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-drawer-body",
				children: [
					ae && /* @__PURE__ */ (0, I.jsx)("div", {
						className: "fm-error-bar",
						role: "alert",
						children: ae
					}),
					N && j?.suggested_name && /* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-suggestion-chip",
						onClick: () => void fe(j.suggested_name),
						children: [/* @__PURE__ */ (0, I.jsx)(De, {
							size: 14,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.applySuggestedName", { name: j.suggested_name }) })]
					}),
					/* @__PURE__ */ (0, I.jsx)(jt, {
						t: e,
						language: t,
						flowerId: n.id,
						photos: n.photos,
						getPhotoUrl: p,
						onUploadPhoto: d,
						onDeletePhoto: f
					}),
					/* @__PURE__ */ (0, I.jsxs)("section", {
						className: "fm-care-card",
						"aria-label": e("plant.careCardTitle"),
						children: [/* @__PURE__ */ (0, I.jsxs)("div", {
							className: "fm-drawer-section-header",
							children: [/* @__PURE__ */ (0, I.jsx)("h3", {
								className: "fm-drawer-section-title",
								children: e("plant.careCardTitle")
							}), n.care_info && /* @__PURE__ */ (0, I.jsx)("span", {
								className: "fm-dev-badge",
								children: n.care_info.source === "ai" ? e("plant.careSourceAi") : e("plant.careSourceManual")
							})]
						}), n.care_info ? /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [
							/* @__PURE__ */ (0, I.jsx)("p", {
								className: "fm-care-summary",
								children: n.care_info.summary
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-care-grid",
								children: [
									n.care_info.light_needs && /* @__PURE__ */ (0, I.jsxs)("div", {
										className: "fm-care-row",
										children: [
											/* @__PURE__ */ (0, I.jsx)(Ne, {
												size: 15,
												"aria-hidden": "true"
											}),
											/* @__PURE__ */ (0, I.jsx)("span", {
												className: "fm-care-row-label",
												children: e("plant.careLight")
											}),
											/* @__PURE__ */ (0, I.jsx)("span", { children: n.care_info.light_needs })
										]
									}),
									n.care_info.watering_notes && /* @__PURE__ */ (0, I.jsxs)("div", {
										className: "fm-care-row",
										children: [
											/* @__PURE__ */ (0, I.jsx)(ne, {
												size: 15,
												"aria-hidden": "true"
											}),
											/* @__PURE__ */ (0, I.jsx)("span", {
												className: "fm-care-row-label",
												children: e("plant.careWatering")
											}),
											/* @__PURE__ */ (0, I.jsx)("span", { children: n.care_info.watering_notes })
										]
									}),
									n.care_info.soil_needs && /* @__PURE__ */ (0, I.jsxs)("div", {
										className: "fm-care-row",
										children: [
											/* @__PURE__ */ (0, I.jsx)(ke, {
												size: 15,
												"aria-hidden": "true"
											}),
											/* @__PURE__ */ (0, I.jsx)("span", {
												className: "fm-care-row-label",
												children: e("plant.careSoil")
											}),
											/* @__PURE__ */ (0, I.jsx)("span", { children: n.care_info.soil_needs })
										]
									})
								]
							}),
							_e && /* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-suggestion-chip",
								onClick: () => void pe(ge),
								children: [/* @__PURE__ */ (0, I.jsx)(De, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsxs)("span", { children: [
									e("plant.careSuggestedInterval"),
									":",
									" ",
									e("plant.applySuggestedInterval", { days: ge })
								] })]
							})
						] }) : /* @__PURE__ */ (0, I.jsxs)("div", {
							className: "fm-care-empty",
							children: [
								/* @__PURE__ */ (0, I.jsx)("h4", { children: e("plant.careEmptyTitle") }),
								/* @__PURE__ */ (0, I.jsx)("p", { children: e("plant.careEmptySubtitle") }),
								/* @__PURE__ */ (0, I.jsxs)("button", {
									type: "button",
									className: "fm-btn-ai",
									disabled: A || !a,
									onClick: () => void de(),
									children: [A ? /* @__PURE__ */ (0, I.jsx)(ue, {
										size: 14,
										className: "fm-spin",
										"aria-hidden": "true"
									}) : /* @__PURE__ */ (0, I.jsx)(De, {
										size: 14,
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, I.jsx)("span", { children: e(A ? "plant.askingAi" : "plant.careAskCta") })]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, I.jsxs)("section", {
						className: "fm-drawer-section",
						children: [
							/* @__PURE__ */ (0, I.jsx)("h3", {
								className: "fm-drawer-section-title",
								children: e("plant.scheduleTitle")
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-form-grid",
								children: [
									/* @__PURE__ */ (0, I.jsxs)("label", {
										className: "fm-form-field",
										children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.intervalDays") }), /* @__PURE__ */ (0, I.jsx)("input", {
											type: "number",
											min: 1,
											max: 365,
											step: 1,
											className: "fm-input",
											placeholder: e("plant.intervalPlaceholder"),
											value: S,
											onChange: (e) => C(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, I.jsxs)("label", {
										className: "fm-form-field",
										children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.dueSoonHours") }), /* @__PURE__ */ (0, I.jsx)("input", {
											type: "number",
											min: 0,
											max: 168,
											step: 1,
											className: "fm-input",
											value: w,
											onChange: (e) => T(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, I.jsxs)("label", {
										className: "fm-form-field fm-form-field-full",
										children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.moistureSensor") }), /* @__PURE__ */ (0, I.jsxs)("select", {
											className: "fm-select",
											value: E,
											onChange: (e) => D(e.target.value),
											children: [/* @__PURE__ */ (0, I.jsx)("option", {
												value: "",
												children: e("plant.moistureNone")
											}), o.map((e) => /* @__PURE__ */ (0, I.jsxs)("option", {
												value: e.entity_id,
												children: [
													e.friendly_name,
													" (",
													e.state,
													e.unit_of_measurement ?? "",
													")"
												]
											}, e.entity_id))]
										})]
									}),
									E && /* @__PURE__ */ (0, I.jsxs)("label", {
										className: "fm-form-field fm-form-field-full",
										children: [/* @__PURE__ */ (0, I.jsxs)("span", { children: [e("plant.moistureThreshold"), i?.moisture_value !== null && i?.moisture_value !== void 0 ? ` · ${e("summary.moisture")}: ${i.moisture_value}%` : ""] }), /* @__PURE__ */ (0, I.jsx)("input", {
											type: "number",
											min: 0,
											max: 100,
											step: 1,
											className: "fm-input",
											value: O,
											onChange: (e) => te(e.target.value)
										})]
									})
								]
							}),
							/* @__PURE__ */ (0, I.jsx)("div", { children: /* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn",
								onClick: () => void le(),
								children: [/* @__PURE__ */ (0, I.jsx)(ee, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.saveSchedule") })]
							}) })
						]
					}),
					/* @__PURE__ */ (0, I.jsxs)("section", {
						className: "fm-drawer-section",
						children: [
							/* @__PURE__ */ (0, I.jsx)("h3", {
								className: "fm-drawer-section-title",
								children: e("plant.historyTitle")
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-water-row",
								children: [/* @__PURE__ */ (0, I.jsx)("input", {
									type: "text",
									className: "fm-input",
									placeholder: e("plant.waterNotePlaceholder"),
									value: k,
									onChange: (e) => re(e.target.value),
									onKeyDown: (e) => {
										e.key === "Enter" && me();
									}
								}), /* @__PURE__ */ (0, I.jsxs)("button", {
									type: "button",
									className: "fm-btn fm-btn-primary",
									onClick: () => void me(),
									children: [/* @__PURE__ */ (0, I.jsx)(ne, {
										size: 14,
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.waterNow") })]
								})]
							}),
							P.length === 0 ? /* @__PURE__ */ (0, I.jsx)("p", {
								className: "fm-quickmenu-sub",
								children: e("plant.historyEmpty")
							}) : /* @__PURE__ */ (0, I.jsx)("ul", {
								className: "fm-history-list",
								children: P.map((r) => /* @__PURE__ */ (0, I.jsxs)("li", {
									className: "fm-history-item",
									children: [/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("span", { children: Mt(r.timestamp, t) }), r.note && /* @__PURE__ */ (0, I.jsx)("span", {
										className: "fm-history-note",
										children: r.note
									})] }), /* @__PURE__ */ (0, I.jsxs)("button", {
										type: "button",
										className: "fm-btn",
										onClick: () => void u(n.id, r.id),
										children: [/* @__PURE__ */ (0, I.jsx)(Te, {
											size: 13,
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.undoWatering") })]
									})]
								}, r.id))
							})
						]
					})
				]
			})]
		})
	});
}
// src/components/plant/FlowerQuickMenu.tsx
var Pt = 268, Ft = 320;
function It({ t: e, flower: t, roomName: n, status: r, viewMode: i, anchor: a, onClose: o, onWaterNow: s, onUploadPhoto: c, onRename: l, onShowDetails: u, onResizeDiameter: d, onDeleteFlower: f }) {
	let p = (0, y.useRef)(null), [m, h] = (0, y.useState)(!1), [g, _] = (0, y.useState)(t.name), [v, b] = (0, y.useState)(!1);
	(0, y.useEffect)(() => {
		_(t.name);
	}, [t.id, t.name]), (0, y.useEffect)(() => {
		let e = (e) => {
			e.key === "Escape" && o();
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [o]);
	let x = typeof window < "u" ? window.innerWidth : 1024, S = typeof window < "u" ? window.innerHeight : 768, C = Math.max(12, Math.min(a.x + 8, x - Pt - 12)), w = Math.max(12, Math.min(a.y + 8, S - Ft - 12)), T = r?.state ?? "unknown", E = async () => {
		let e = g.trim();
		e && (await l(t, e), h(!1));
	}, O = async (e) => {
		let n = e.target.files?.[0];
		if (e.target.value = "", n) {
			b(!0);
			try {
				await c(t.id, n);
			} finally {
				b(!1);
			}
		}
	}, ee = (e) => {
		d && d(t, Math.max(.1, Math.min(3, Math.round((t.diameter_m + e) * 100) / 100)));
	};
	return /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [/* @__PURE__ */ (0, I.jsx)("div", {
		className: "fm-quickmenu-backdrop",
		onClick: o,
		"aria-hidden": "true"
	}), /* @__PURE__ */ (0, I.jsxs)("div", {
		className: "fm-quickmenu",
		role: "dialog",
		"aria-label": e("plant.quickMenuAria"),
		style: {
			left: C,
			top: w
		},
		children: [
			/* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-quickmenu-header",
				children: [/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("h3", {
					className: "fm-quickmenu-title",
					children: t.name
				}), /* @__PURE__ */ (0, I.jsxs)("p", {
					className: "fm-quickmenu-sub",
					children: [t.species ? `${t.species} · ` : "", n]
				})] }), /* @__PURE__ */ (0, I.jsx)("span", {
					className: `fm-pill fm-pill-${T}`,
					children: e(`status.${T}`)
				})]
			}),
			m ? /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-quickmenu-rename",
				children: [/* @__PURE__ */ (0, I.jsx)("input", {
					type: "text",
					className: "fm-input",
					value: g,
					autoFocus: !0,
					"aria-label": e("inspector.flowerName"),
					onChange: (e) => _(e.target.value),
					onKeyDown: (e) => {
						e.key === "Enter" ? E() : e.key === "Escape" && (h(!1), _(t.name));
					}
				}), /* @__PURE__ */ (0, I.jsxs)("div", {
					className: "fm-quickmenu-rename-actions",
					children: [/* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-btn fm-btn-primary",
						onClick: () => void E(),
						children: e("floors.saveName")
					}), /* @__PURE__ */ (0, I.jsx)("button", {
						type: "button",
						className: "fm-btn",
						onClick: () => {
							h(!1), _(t.name);
						},
						children: e("floors.cancel")
					})]
				})]
			}) : /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-quickmenu-actions",
				children: [
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-quickmenu-btn fm-quickmenu-btn-primary",
						onClick: () => {
							s(t.id), o();
						},
						children: [/* @__PURE__ */ (0, I.jsx)(ne, {
							size: 15,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("summary.waterNow") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-quickmenu-btn",
						disabled: v,
						onClick: () => p.current?.click(),
						children: [/* @__PURE__ */ (0, I.jsx)(D, {
							size: 15,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e(v ? "plant.uploadingPhoto" : "plant.uploadPhoto") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-quickmenu-btn",
						onClick: () => h(!0),
						children: [/* @__PURE__ */ (0, I.jsx)(Se, {
							size: 15,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.rename") })]
					}),
					/* @__PURE__ */ (0, I.jsxs)("button", {
						type: "button",
						className: "fm-quickmenu-btn",
						onClick: () => {
							o(), u(t.id);
						},
						children: [/* @__PURE__ */ (0, I.jsx)(oe, {
							size: 15,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.showDetails") })]
					}),
					i === "editor" && /* @__PURE__ */ (0, I.jsxs)(I.Fragment, { children: [
						/* @__PURE__ */ (0, I.jsx)("div", { className: "fm-quickmenu-divider" }),
						d && /* @__PURE__ */ (0, I.jsxs)("div", {
							className: "fm-quickmenu-size-row",
							children: [/* @__PURE__ */ (0, I.jsx)("span", { children: e("plant.sizeStep") }), /* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-quickmenu-stepper",
								children: [
									/* @__PURE__ */ (0, I.jsx)("button", {
										type: "button",
										className: "fm-icon-btn",
										"aria-label": e("plant.decreaseDiameter"),
										onClick: () => ee(-.05),
										children: /* @__PURE__ */ (0, I.jsx)(ge, { size: 13 })
									}),
									/* @__PURE__ */ (0, I.jsxs)("strong", { children: [t.diameter_m.toFixed(2), " m"] }),
									/* @__PURE__ */ (0, I.jsx)("button", {
										type: "button",
										className: "fm-icon-btn",
										"aria-label": e("plant.increaseDiameter"),
										onClick: () => ee(.05),
										children: /* @__PURE__ */ (0, I.jsx)(Ce, { size: 13 })
									})
								]
							})]
						}),
						f && /* @__PURE__ */ (0, I.jsxs)("button", {
							type: "button",
							className: "fm-quickmenu-btn fm-quickmenu-btn-danger",
							onClick: () => {
								f(t.id), o();
							},
							children: [/* @__PURE__ */ (0, I.jsx)(Fe, {
								size: 15,
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, I.jsx)("span", { children: e("inspector.deleteFlower") })]
						})
					] })
				]
			}),
			/* @__PURE__ */ (0, I.jsx)("input", {
				ref: p,
				type: "file",
				accept: "image/*",
				hidden: !0,
				onChange: (e) => void O(e)
			})
		]
	})] });
}
// src/i18n/index.ts
var Lt = {
	en: {
		"app.title": "Flower Management",
		"app.loading": "Loading floorplan…",
		"app.errorPrefix": "Error:",
		"app.devBadge": "Dev Mode",
		"views.editor": "Editor",
		"views.3d": "3D View",
		"views.pixel": "Pixel",
		"floors.label": "Floor",
		"floors.add": "Add Floor",
		"floors.rename": "Rename Floor",
		"floors.delete": "Delete Floor",
		"floors.saveName": "Save",
		"floors.cancel": "Cancel",
		"floors.newNamePrompt": "New floor name",
		"floors.defaultNewName": "Upper Floor",
		"status.ok": "Healthy",
		"status.due_soon": "Due Soon",
		"status.overdue": "Needs Water",
		"status.unknown": "Unconfigured",
		"status.empty": "No Plants",
		"status.lowMoisture": "Low soil moisture",
		"theme.light": "Light",
		"theme.dark": "Dark",
		"theme.toggleAria": "Toggle light or dark theme",
		"lang.toggleAria": "Switch language",
		"shell.editorTitle": "2D Floorplan Editor",
		"shell.editorSubtitle": "Interactive 2D wall & room builder (meters) arrives in Phase 2. Live floor & plant data is connected below.",
		"shell.3dTitle": "3D Architectural View",
		"shell.3dSubtitle": "Three.js 3D scene with 2.5 m walls and dynamic 80% → 30% room-hover cutaway arrives in Phase 4.",
		"shell.pixelTitle": "Pixel Scene",
		"shell.pixelSubtitle": "Real-time low-res pixel-art post-processing over the shared 3D scene arrives in Phase 5.",
		"summary.rooms": "Rooms",
		"summary.plants": "Plants",
		"summary.walls": "Walls",
		"summary.unassigned": "Outside Rooms",
		"summary.waterNow": "Watered Now",
		"summary.noRooms": "No rooms on this floor yet.",
		"summary.noPlants": "No plants placed on this floor yet.",
		"summary.diameter": "Diameter",
		"summary.moisture": "Moisture",
		"summary.nextWater": "Next water",
		"summary.overdueBy": "Overdue",
		"summary.inHours": "in {hours}h",
		"summary.inDays": "in {days}d",
		"summary.resetDemo": "Reset Demo Data",
		"editor.toolSelect": "Select",
		"editor.toolRoom": "Room",
		"editor.toolWall": "Wall",
		"editor.toolFlower": "Flower",
		"editor.gridSnap": "Grid Snap",
		"editor.zoomIn": "Zoom In",
		"editor.zoomOut": "Zoom Out",
		"editor.resetView": "Fit View",
		"editor.canvasAria": "2D Floorplan Canvas",
		"editor.hintSelect": "Click a wall, room, or plant to inspect. Drag plants or vertices to move. Drag background to pan.",
		"editor.hintRoom": "Drag on the grid to place a rectangular room, or enter exact W × D meters in the Inspector.",
		"editor.hintWall": "Click to start and chain walls. Type meters (e.g. 3.5) + Enter to lock exact length. Esc to finish.",
		"editor.hintFlower": "Click anywhere on the floorplan to place a new flower (auto-assigned to its room).",
		"editor.liveLength": "Exact length: {value} m (Enter to lock)",
		"editor.defaultFlowerName": "New Flower",
		"inspector.title": "Inspector",
		"inspector.nothingSelected": "Select a wall, room, or flower on the canvas to edit exact meter dimensions.",
		"inspector.wallTitle": "Wall Segment",
		"inspector.wallLength": "Length (m)",
		"inspector.keepRectAligned": "Keep rectangular room aligned",
		"inspector.applyLength": "Apply Length",
		"inspector.deleteWall": "Delete Wall",
		"inspector.roomTitle": "Room",
		"inspector.roomName": "Room Name",
		"inspector.roomArea": "Area",
		"inspector.saveRoom": "Save Name",
		"inspector.flowerTitle": "Flower",
		"inspector.flowerName": "Plant Name",
		"inspector.flowerSpecies": "Species",
		"inspector.flowerRoom": "Assigned Room",
		"inspector.flowerDiameter": "Diameter (m)",
		"inspector.flowerPosition": "Position (m)",
		"inspector.deleteFlower": "Remove Flower",
		"inspector.quickRoomTitle": "Add Exact Room",
		"inspector.widthM": "Width (m)",
		"inspector.depthM": "Depth (m)",
		"inspector.optionalName": "Room Name (optional)",
		"inspector.placeRoom": "Add Room",
		"inspector.floorStats": "Floor Summary",
		"plant.quickMenuAria": "Flower quick actions",
		"plant.uploadPhoto": "Upload Status Photo",
		"plant.uploadingPhoto": "Uploading…",
		"plant.rename": "Rename",
		"plant.showDetails": "Show Details",
		"plant.closeDetails": "Close Details",
		"plant.askAi": "AskAI",
		"plant.askingAi": "Analyzing…",
		"plant.aiUnavailable": "AskAI is not configured in Home Assistant.",
		"plant.applySuggestedName": "Use suggested name: {name}",
		"plant.applySuggestedInterval": "Apply {days} days",
		"plant.careCardTitle": "Plant Care Guide",
		"plant.careEmptyTitle": "No care guide yet",
		"plant.careEmptySubtitle": "Use AskAI to identify this plant, assess its latest photo, and generate tailored care tips.",
		"plant.careAskCta": "Ask AI for Care Guide",
		"plant.careLight": "Light",
		"plant.careWatering": "Watering",
		"plant.careSoil": "Soil",
		"plant.careSuggestedInterval": "AI suggested interval",
		"plant.careSourceAi": "AI Generated",
		"plant.careSourceManual": "Manual",
		"plant.photosTitle": "Status Photos",
		"plant.photosEmpty": "No status photos yet. Upload a photo to track growth and health.",
		"plant.photoDelete": "Delete Photo",
		"plant.photoHealthNote": "AI Health Note",
		"plant.photoCount": "{count} photos",
		"plant.scheduleTitle": "Watering & Soil Moisture",
		"plant.intervalDays": "Watering Interval (days)",
		"plant.intervalPlaceholder": "e.g. 7",
		"plant.dueSoonHours": "Due Soon Window (hours)",
		"plant.moistureSensor": "Soil Moisture Sensor",
		"plant.moistureNone": "None (schedule only)",
		"plant.moistureThreshold": "Low Moisture Threshold (%)",
		"plant.saveSchedule": "Save Settings",
		"plant.waterNotePlaceholder": "Optional note (e.g. with fertilizer)",
		"plant.historyTitle": "Watering History",
		"plant.historyEmpty": "No watering events logged yet.",
		"plant.undoWatering": "Undo",
		"plant.sizeStep": "Footprint Size",
		"plant.decreaseDiameter": "Decrease diameter",
		"plant.increaseDiameter": "Increase diameter",
		"plant.speciesPlaceholder": "Species (optional)"
	},
	de: {
		"app.title": "Pflanzenverwaltung",
		"app.loading": "Grundriss wird geladen…",
		"app.errorPrefix": "Fehler:",
		"app.devBadge": "Dev-Modus",
		"views.editor": "Editor",
		"views.3d": "3D-Ansicht",
		"views.pixel": "Pixel",
		"floors.label": "Etage",
		"floors.add": "Etage hinzufügen",
		"floors.rename": "Etage umbenennen",
		"floors.delete": "Etage löschen",
		"floors.saveName": "Speichern",
		"floors.cancel": "Abbrechen",
		"floors.newNamePrompt": "Name der neuen Etage",
		"floors.defaultNewName": "Obergeschoss",
		"status.ok": "Versorgt",
		"status.due_soon": "Bald fällig",
		"status.overdue": "Gießen nötig",
		"status.unknown": "Unkonfiguriert",
		"status.empty": "Keine Pflanzen",
		"status.lowMoisture": "Geringe Bodenfeuchte",
		"theme.light": "Hell",
		"theme.dark": "Dunkel",
		"theme.toggleAria": "Helles oder dunkles Design umschalten",
		"lang.toggleAria": "Sprache wechseln",
		"shell.editorTitle": "2D-Grundriss-Editor",
		"shell.editorSubtitle": "Interaktiver 2D-Wand- & Raum-Editor (in Metern) folgt in Phase 2. Live-Etagen- & Pflanzendaten sind unten verbunden.",
		"shell.3dTitle": "3D-Architekturansicht",
		"shell.3dSubtitle": "Three.js-3D-Szene mit 2,5 m hohen Wänden und dynamischem 80% → 30% Raumausschnitt folgt in Phase 4.",
		"shell.pixelTitle": "Pixel-Szene",
		"shell.pixelSubtitle": "Echtzeit-Pixel-Art-Post-Processing über der gemeinsamen 3D-Szene folgt in Phase 5.",
		"summary.rooms": "Räume",
		"summary.plants": "Pflanzen",
		"summary.walls": "Wände",
		"summary.unassigned": "Außerhalb von Räumen",
		"summary.waterNow": "Jetzt gegossen",
		"summary.noRooms": "Noch keine Räume auf dieser Etage.",
		"summary.noPlants": "Noch keine Pflanzen auf dieser Etage.",
		"summary.diameter": "Durchmesser",
		"summary.moisture": "Feuchte",
		"summary.nextWater": "Nächstes Gießen",
		"summary.overdueBy": "Überfällig",
		"summary.inHours": "in {hours} Std.",
		"summary.inDays": "in {days} T.",
		"summary.resetDemo": "Demo-Daten zurücksetzen",
		"editor.toolSelect": "Auswahl",
		"editor.toolRoom": "Raum",
		"editor.toolWall": "Wand",
		"editor.toolFlower": "Pflanze",
		"editor.gridSnap": "Rasterfang",
		"editor.zoomIn": "Vergrößern",
		"editor.zoomOut": "Verkleinern",
		"editor.resetView": "Ansicht einpassen",
		"editor.canvasAria": "2D-Grundriss-Zeichenfläche",
		"editor.hintSelect": "Wand, Raum oder Pflanze anklicken. Pflanzen oder Ecken zum Verschieben ziehen. Hintergrund zum Verschieben ziehen.",
		"editor.hintRoom": "Auf dem Raster ziehen, um einen rechteckigen Raum zu platzieren, oder exakte B × T Meter rechts eingeben.",
		"editor.hintWall": "Klicken zum Zeichnen verbundener Wände. Meter eintippen (z. B. 3.5) + Enter für exakte Länge. Esc zum Beenden.",
		"editor.hintFlower": "Auf den Grundriss klicken, um eine neue Pflanze zu platzieren (automatische Raumzuordnung).",
		"editor.liveLength": "Exakte Länge: {value} m (Enter zum Übernehmen)",
		"editor.defaultFlowerName": "Neue Pflanze",
		"inspector.title": "Inspektor",
		"inspector.nothingSelected": "Wand, Raum oder Pflanze auf dem Grundriss auswählen, um exakte Metermaße zu bearbeiten.",
		"inspector.wallTitle": "Wandsegment",
		"inspector.wallLength": "Länge (m)",
		"inspector.keepRectAligned": "Rechteckigen Raum ausgerichtet halten",
		"inspector.applyLength": "Länge anwenden",
		"inspector.deleteWall": "Wand löschen",
		"inspector.roomTitle": "Raum",
		"inspector.roomName": "Raumname",
		"inspector.roomArea": "Fläche",
		"inspector.saveRoom": "Namen speichern",
		"inspector.flowerTitle": "Pflanze",
		"inspector.flowerName": "Pflanzenname",
		"inspector.flowerSpecies": "Art",
		"inspector.flowerRoom": "Zugeordneter Raum",
		"inspector.flowerDiameter": "Durchmesser (m)",
		"inspector.flowerPosition": "Position (m)",
		"inspector.deleteFlower": "Pflanze entfernen",
		"inspector.quickRoomTitle": "Exakten Raum hinzufügen",
		"inspector.widthM": "Breite (m)",
		"inspector.depthM": "Tiefe (m)",
		"inspector.optionalName": "Raumname (optional)",
		"inspector.placeRoom": "Raum hinzufügen",
		"inspector.floorStats": "Etagen-Übersicht",
		"plant.quickMenuAria": "Schnellaktionen für Pflanze",
		"plant.uploadPhoto": "Statusfoto hochladen",
		"plant.uploadingPhoto": "Wird hochgeladen…",
		"plant.rename": "Umbenennen",
		"plant.showDetails": "Details anzeigen",
		"plant.closeDetails": "Details schließen",
		"plant.askAi": "AskAI",
		"plant.askingAi": "Analysiere…",
		"plant.aiUnavailable": "AskAI ist in Home Assistant nicht konfiguriert.",
		"plant.applySuggestedName": "Vorschlag übernehmen: {name}",
		"plant.applySuggestedInterval": "{days} Tage übernehmen",
		"plant.careCardTitle": "Pflegehinweise",
		"plant.careEmptyTitle": "Noch keine Pflegehinweise",
		"plant.careEmptySubtitle": "Nutze AskAI, um diese Pflanze zu bestimmen, das neueste Foto zu bewerten und passende Pflegetipps zu erstellen.",
		"plant.careAskCta": "KI nach Pflegehinweisen fragen",
		"plant.careLight": "Licht",
		"plant.careWatering": "Gießen",
		"plant.careSoil": "Erde",
		"plant.careSuggestedInterval": "KI-Empfehlung Intervall",
		"plant.careSourceAi": "KI-generiert",
		"plant.careSourceManual": "Manuell",
		"plant.photosTitle": "Statusfotos",
		"plant.photosEmpty": "Noch keine Statusfotos. Lade ein Foto hoch, um Wachstum und Gesundheit zu verfolgen.",
		"plant.photoDelete": "Foto löschen",
		"plant.photoHealthNote": "KI-Gesundheitshinweis",
		"plant.photoCount": "{count} Fotos",
		"plant.scheduleTitle": "Gießplan & Bodenfeuchte",
		"plant.intervalDays": "Gießintervall (Tage)",
		"plant.intervalPlaceholder": "z. B. 7",
		"plant.dueSoonHours": "Vorwarnzeit (Stunden)",
		"plant.moistureSensor": "Bodenfeuchtesensor",
		"plant.moistureNone": "Keiner (nur Zeitplan)",
		"plant.moistureThreshold": "Mindestfeuchte (%)",
		"plant.saveSchedule": "Einstellungen speichern",
		"plant.waterNotePlaceholder": "Optionale Notiz (z. B. mit Dünger)",
		"plant.historyTitle": "Gießverlauf",
		"plant.historyEmpty": "Noch keine Gießvorgänge erfasst.",
		"plant.undoWatering": "Rückgängig",
		"plant.sizeStep": "Durchmesser",
		"plant.decreaseDiameter": "Durchmesser verringern",
		"plant.increaseDiameter": "Durchmesser vergrößern",
		"plant.speciesPlaceholder": "Art (optional)"
	}
};
function Rt(e) {
	return e && e.toLowerCase().startsWith("de") ? "de" : "en";
}
function zt(e, t, n) {
	let r = (Lt[e] ?? Lt.en)[t] ?? Lt.en[t] ?? t;
	if (n) for (let [e, t] of Object.entries(n)) r = r.replaceAll(`{${e}}`, String(t));
	return r;
}
function Bt(e) {
	return (t, n) => zt(e, t, n);
}
// src/state/useFlowerStore.ts
function Vt(e) {
	let [t, n] = (0, y.useState)(null), [r, i] = (0, y.useState)(!0), [a, o] = (0, y.useState)(null), [s, c] = (0, y.useState)("editor"), [l, u] = (0, y.useState)(null), d = (0, y.useCallback)((e) => {
		n(e), u((t) => t && e.data.floors.some((e) => e.id === t) ? t : e.data.floors[0]?.id ?? null);
	}, []), f = (0, y.useCallback)(async () => {
		i(!0), o(null);
		try {
			let t = await e.getState();
			d(t);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		} finally {
			i(!1);
		}
	}, [e, d]);
	(0, y.useEffect)(() => {
		let t = !0, n;
		return (async () => {
			try {
				let r = await e.getState();
				if (!t) return;
				d(r), i(!1), n = await e.subscribe((e) => {
					t && d(e);
				});
			} catch (e) {
				if (!t) return;
				o(e instanceof Error ? e.message : String(e)), i(!1);
			}
		})(), () => {
			t = !1, n?.();
		};
	}, [e, d]);
	let p = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.saveFloorplan(t);
			d(n);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), m = (0, y.useCallback)(async (n) => {
		o(null);
		try {
			let r = new Set(t?.data.floors.map((e) => e.id) ?? []), i = await e.upsertFloor(n);
			if (d(i), !n.floor_id) {
				let e = i.data.floors.find((e) => !r.has(e.id));
				e && u(e.id);
			}
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [
		e,
		d,
		t
	]), h = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.deleteFloor(t);
			d(n);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), g = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.upsertFlower(t);
			return d(n), n.flower;
		} catch (e) {
			return o(e instanceof Error ? e.message : String(e)), null;
		}
	}, [e, d]), _ = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.deleteFlower(t);
			d(n);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), v = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.waterFlower(t);
			d(n);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), b = (0, y.useCallback)(async (t, n) => {
		o(null);
		try {
			let r = await e.unwaterFlower(t, n);
			d(r);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), x = (0, y.useCallback)(async (t, n) => {
		o(null);
		try {
			let r = await e.uploadPhoto(t, n), i = await e.getState();
			return d(i), r;
		} catch (e) {
			return o(e instanceof Error ? e.message : String(e)), null;
		}
	}, [e, d]), S = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			await e.deletePhoto(t);
			let n = await e.getState();
			d(n);
		} catch (e) {
			o(e instanceof Error ? e.message : String(e));
		}
	}, [e, d]), C = (0, y.useCallback)(async (t, n = "full") => e.getPhotoUrl(t, n), [e]), w = (0, y.useCallback)(async (t) => {
		o(null);
		try {
			let n = await e.askAi(t), r = await e.getState();
			return d(r), n;
		} catch (e) {
			let t = e instanceof Error ? e.message : String(e);
			throw o(t), Error(t);
		}
	}, [e, d]), T = (0, y.useCallback)(() => e.listMoistureSensors(), [e]);
	return {
		state: t,
		loading: r,
		error: a,
		activeView: s,
		setActiveView: c,
		activeFloorId: l,
		setActiveFloorId: u,
		activeFloor: (0, y.useMemo)(() => !t || !l ? null : t.data.floors.find((e) => e.id === l) ?? null, [t, l]),
		activeFloorFlowers: (0, y.useMemo)(() => !t || !l ? [] : Object.values(t.data.flowers).filter((e) => e.floor_id === l).sort((e, t) => e.name.localeCompare(t.name)), [t, l]),
		refresh: f,
		saveFloorplan: p,
		upsertFloor: m,
		deleteFloor: h,
		upsertFlower: g,
		deleteFlower: _,
		waterFlower: v,
		unwaterFlower: b,
		uploadPhoto: x,
		deletePhoto: S,
		getPhotoUrl: C,
		askAi: w,
		listMoistureSensors: T
	};
}
// src/App.tsx
function Ht(e, t) {
	return e ? e.reason === "low_moisture" ? t("status.lowMoisture") : e.hours_until_water === null ? null : e.hours_until_water <= 0 ? t("summary.overdueBy") : e.hours_until_water < 48 ? t("summary.inHours", { hours: Math.ceil(e.hours_until_water) }) : t("summary.inDays", { days: Math.round(e.hours_until_water / 24) }) : null;
}
function Ut(e, t) {
	return e === "3d" ? {
		title: t("shell.3dTitle"),
		subtitle: t("shell.3dSubtitle")
	} : e === "pixel" ? {
		title: t("shell.pixelTitle"),
		subtitle: t("shell.pixelSubtitle")
	} : {
		title: t("shell.editorTitle"),
		subtitle: t("shell.editorSubtitle")
	};
}
function Wt({ client: e, theme: t, language: n, isDevMode: r, onToggleTheme: i, onToggleLanguage: a, onResetDemo: o }) {
	let s = (0, y.useMemo)(() => Bt(n), [n]), c = Vt(e), [l, u] = (0, y.useState)(null), [d, f] = (0, y.useState)(null), p = (e) => {
		let t = c.state?.data.floors.find((t) => t.id === e.floor_id);
		return e.room_id && t?.rooms[e.room_id] ? t.rooms[e.room_id].name : s("summary.unassigned");
	}, m = async (e, t) => {
		await c.upsertFlower({
			flower_id: e.id,
			floor_id: e.floor_id,
			name: t,
			species: e.species ?? null,
			x: e.x,
			y: e.y,
			diameter_m: e.diameter_m,
			watering_interval_days: e.watering_interval_days,
			due_soon_hours: e.due_soon_hours,
			moisture_entity_id: e.moisture_entity_id,
			moisture_low_threshold: e.moisture_low_threshold,
			care_info: e.care_info
		});
	}, h = async (e, t) => {
		await c.upsertFlower({
			flower_id: e.id,
			floor_id: e.floor_id,
			name: e.name,
			species: e.species ?? null,
			x: e.x,
			y: e.y,
			diameter_m: t,
			watering_interval_days: e.watering_interval_days,
			due_soon_hours: e.due_soon_hours,
			moisture_entity_id: e.moisture_entity_id,
			moisture_low_threshold: e.moisture_low_threshold,
			care_info: e.care_info
		});
	}, g = l && c.state ? c.state.data.flowers[l.flowerId] ?? null : null, _ = d && c.state ? c.state.data.flowers[d] ?? null : null, v = () => {
		let e = c.state?.data.floors.length ?? 0, t = `${s("floors.defaultNewName")} ${e + 1}`;
		c.upsertFloor({ name: t });
	}, b = (e, t) => {
		c.upsertFloor({
			floor_id: e,
			name: t
		});
	}, x = (e) => {
		c.deleteFloor(e);
	}, S = Ut(c.activeView, s), C = c.activeFloor ? Object.values(c.activeFloor.rooms) : [], w = c.activeFloor ? Object.keys(c.activeFloor.walls).length : 0;
	return /* @__PURE__ */ (0, I.jsxs)("div", {
		className: "fm-root",
		"data-theme": t,
		"data-view": c.activeView,
		children: [
			/* @__PURE__ */ (0, I.jsx)(Ge, {
				t: s,
				activeView: c.activeView,
				onSelectView: c.setActiveView,
				floors: c.state?.data.floors ?? [],
				activeFloorId: c.activeFloorId,
				onSelectFloor: c.setActiveFloorId,
				onAddFloor: v,
				onRenameFloor: b,
				onDeleteFloor: x,
				activeFloorFlowers: c.activeFloorFlowers,
				flowerStatuses: c.state?.flower_statuses ?? {},
				isDevMode: r,
				theme: t,
				onToggleTheme: i,
				language: n,
				onToggleLanguage: a
			}),
			c.error && /* @__PURE__ */ (0, I.jsxs)("div", {
				className: "fm-error-bar",
				role: "alert",
				children: [
					s("app.errorPrefix"),
					" ",
					c.error
				]
			}),
			c.loading || !c.state || !c.activeFloor ? /* @__PURE__ */ (0, I.jsx)("main", {
				className: "fm-main",
				children: /* @__PURE__ */ (0, I.jsx)("div", {
					className: "fm-empty",
					children: s("app.loading")
				})
			}) : c.activeView === "editor" ? /* @__PURE__ */ (0, I.jsx)(kt, {
				t: s,
				floor: c.activeFloor,
				flowers: c.activeFloorFlowers,
				flowerStatuses: c.state.flower_statuses,
				onSaveFloorplan: c.saveFloorplan,
				onUpsertFlower: c.upsertFlower,
				onDeleteFlower: c.deleteFlower,
				onWaterFlower: (e) => c.waterFlower({ flower_id: e }),
				onOpenFlowerMenu: (e, t) => u({
					flowerId: e,
					anchor: t
				}),
				onOpenFlowerDetails: (e) => {
					u(null), f(e);
				},
				isDevMode: r,
				onResetDemo: o
			}) : /* @__PURE__ */ (0, I.jsxs)("main", {
				className: "fm-main",
				children: [/* @__PURE__ */ (0, I.jsxs)("section", {
					className: "fm-banner",
					children: [/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("h1", { children: S.title }), /* @__PURE__ */ (0, I.jsx)("p", { children: S.subtitle })] }), /* @__PURE__ */ (0, I.jsxs)("div", {
						className: "fm-metrics",
						children: [
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-metric",
								children: [/* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-value",
									children: C.length
								}), /* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-label",
									children: s("summary.rooms")
								})]
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-metric",
								children: [/* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-value",
									children: w
								}), /* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-label",
									children: s("summary.walls")
								})]
							}),
							/* @__PURE__ */ (0, I.jsxs)("div", {
								className: "fm-metric",
								children: [/* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-value",
									children: c.activeFloorFlowers.length
								}), /* @__PURE__ */ (0, I.jsx)("div", {
									className: "fm-metric-label",
									children: s("summary.plants")
								})]
							}),
							r && o && /* @__PURE__ */ (0, I.jsxs)("button", {
								type: "button",
								className: "fm-btn",
								onClick: o,
								children: [/* @__PURE__ */ (0, I.jsx)(Te, {
									size: 14,
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, I.jsx)("span", { children: s("summary.resetDemo") })]
							})
						]
					})]
				}), c.activeFloorFlowers.length === 0 ? /* @__PURE__ */ (0, I.jsx)("div", {
					className: "fm-empty",
					children: s("summary.noPlants")
				}) : /* @__PURE__ */ (0, I.jsx)("section", {
					className: "fm-grid",
					"aria-label": s("summary.plants"),
					children: c.activeFloorFlowers.map((e) => {
						let t = c.state?.flower_statuses[e.id], n = t?.state ?? "unknown", r = e.room_id && c.activeFloor?.rooms[e.room_id] ? c.activeFloor.rooms[e.room_id]?.name : s("summary.unassigned"), i = Ht(t, s);
						return /* @__PURE__ */ (0, I.jsxs)("article", {
							className: "fm-card fm-card-clickable",
							onClick: (t) => u({
								flowerId: e.id,
								anchor: {
									x: t.clientX,
									y: t.clientY
								}
							}),
							children: [
								/* @__PURE__ */ (0, I.jsxs)("div", {
									className: "fm-card-header",
									children: [/* @__PURE__ */ (0, I.jsxs)("div", { children: [/* @__PURE__ */ (0, I.jsx)("h2", {
										className: "fm-card-title",
										children: e.name
									}), /* @__PURE__ */ (0, I.jsxs)("p", {
										className: "fm-card-sub",
										children: [e.species ? `${e.species} · ` : "", r]
									})] }), /* @__PURE__ */ (0, I.jsx)("span", {
										className: `fm-pill fm-pill-${n}`,
										children: s(`status.${n}`)
									})]
								}),
								/* @__PURE__ */ (0, I.jsxs)("div", {
									className: "fm-card-meta",
									children: [
										/* @__PURE__ */ (0, I.jsxs)("span", { children: [
											s("summary.diameter"),
											":",
											" ",
											e.diameter_m.toFixed(2),
											" m"
										] }),
										t?.moisture_value !== null && t?.moisture_value !== void 0 && /* @__PURE__ */ (0, I.jsxs)("span", { children: [
											s("summary.moisture"),
											": ",
											t.moisture_value,
											"%"
										] }),
										i && /* @__PURE__ */ (0, I.jsxs)("span", { children: [
											s("summary.nextWater"),
											": ",
											i
										] })
									]
								}),
								/* @__PURE__ */ (0, I.jsx)("div", { children: /* @__PURE__ */ (0, I.jsxs)("button", {
									type: "button",
									className: "fm-btn fm-btn-primary",
									onClick: (t) => {
										t.stopPropagation(), c.waterFlower({ flower_id: e.id });
									},
									children: [/* @__PURE__ */ (0, I.jsx)(ne, {
										size: 14,
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, I.jsx)("span", { children: s("summary.waterNow") })]
								}) })
							]
						}, e.id);
					})
				})]
			}),
			l && g && /* @__PURE__ */ (0, I.jsx)(It, {
				t: s,
				flower: g,
				roomName: p(g),
				status: c.state?.flower_statuses[g.id],
				viewMode: c.activeView,
				anchor: l.anchor,
				onClose: () => u(null),
				onWaterNow: async (e) => {
					await c.waterFlower({ flower_id: e });
				},
				onUploadPhoto: async (e, t) => {
					await c.uploadPhoto(e, t);
				},
				onRename: m,
				onShowDetails: (e) => {
					u(null), f(e);
				},
				onResizeDiameter: h,
				onDeleteFlower: async (e) => {
					await c.deleteFlower(e), d === e && f(null);
				}
			}),
			_ && /* @__PURE__ */ (0, I.jsx)(Nt, {
				t: s,
				language: n,
				flower: _,
				roomName: p(_),
				status: c.state?.flower_statuses[_.id],
				aiAvailable: c.state?.ai_available ?? !1,
				moistureSensors: c.listMoistureSensors(),
				onClose: () => f(null),
				onUpsertFlower: c.upsertFlower,
				onWaterFlower: async (e, t) => {
					await c.waterFlower({
						flower_id: e,
						note: t
					});
				},
				onUnwaterFlower: c.unwaterFlower,
				onUploadPhoto: async (e, t) => {
					await c.uploadPhoto(e, t);
				},
				onDeletePhoto: c.deletePhoto,
				getPhotoUrl: c.getPhotoUrl,
				onAskAi: c.askAi
			})
		]
	});
}
// src/api/HaApiClient.ts
var Gt = "flower_management", Kt = class {
	hass;
	photoObjectUrls = /* @__PURE__ */ new Map();
	constructor(e) {
		this.hass = e;
	}
	setHass(e) {
		this.hass = e;
	}
	dispose() {
		for (let e of this.photoObjectUrls.values()) URL.revokeObjectURL(e);
		this.photoObjectUrls.clear();
	}
	async getState() {
		return this.hass.callWS({ type: `${Gt}/get_state` });
	}
	async subscribe(e) {
		return this.hass.connection?.subscribeMessage ? this.hass.connection.subscribeMessage((t) => e(t), { type: `${Gt}/subscribe` }) : () => void 0;
	}
	async saveFloorplan(e) {
		return this.hass.callWS({
			type: `${Gt}/save_floorplan`,
			floor_id: e.floor_id,
			vertices: e.vertices,
			walls: e.walls,
			rooms: e.rooms
		});
	}
	async upsertFloor(e) {
		let t = {
			type: `${Gt}/floor/upsert`,
			name: e.name
		};
		return e.floor_id !== void 0 && (t.floor_id = e.floor_id), e.order !== void 0 && (t.order = e.order), e.wall_height_m !== void 0 && (t.wall_height_m = e.wall_height_m), e.wall_thickness_m !== void 0 && (t.wall_thickness_m = e.wall_thickness_m), this.hass.callWS(t);
	}
	async deleteFloor(e) {
		return this.hass.callWS({
			type: `${Gt}/floor/delete`,
			floor_id: e
		});
	}
	async upsertFlower(e) {
		let t = {
			type: `${Gt}/flower/upsert`,
			floor_id: e.floor_id,
			name: e.name,
			x: e.x,
			y: e.y,
			diameter_m: e.diameter_m
		};
		return e.flower_id !== void 0 && (t.flower_id = e.flower_id), e.species !== void 0 && (t.species = e.species), e.watering_interval_days !== void 0 && (t.watering_interval_days = e.watering_interval_days), e.due_soon_hours !== void 0 && (t.due_soon_hours = e.due_soon_hours), e.moisture_entity_id !== void 0 && (t.moisture_entity_id = e.moisture_entity_id), e.moisture_low_threshold !== void 0 && (t.moisture_low_threshold = e.moisture_low_threshold), e.care_info !== void 0 && (t.care_info = e.care_info), this.hass.callWS(t);
	}
	async deleteFlower(e) {
		return this.hass.callWS({
			type: `${Gt}/flower/delete`,
			flower_id: e
		});
	}
	async waterFlower(e) {
		let t = {
			type: `${Gt}/flower/water`,
			flower_id: e.flower_id
		};
		return e.timestamp !== void 0 && (t.timestamp = e.timestamp), e.note !== void 0 && (t.note = e.note), this.hass.callWS(t);
	}
	async unwaterFlower(e, t) {
		return this.hass.callWS({
			type: `${Gt}/flower/unwater`,
			flower_id: e,
			event_id: t
		});
	}
	async authenticatedFetch(e, t) {
		if (this.hass.fetchWithAuth) return this.hass.fetchWithAuth(e, t);
		let n = new Headers(t?.headers), r = this.hass.auth?.data?.access_token;
		return r && n.set("Authorization", `Bearer ${r}`), fetch(e, {
			...t,
			headers: n
		});
	}
	async uploadPhoto(e, t) {
		let n = new FormData();
		n.append("file", t);
		let r = await this.authenticatedFetch(`/api/${Gt}/flowers/${encodeURIComponent(e)}/photos`, {
			method: "POST",
			body: n
		});
		if (!r.ok) throw Error(`Photo upload failed (${r.status})`);
		return await r.json();
	}
	async deletePhoto(e) {
		let t = await this.authenticatedFetch(`/api/${Gt}/photos/${encodeURIComponent(e)}`, { method: "DELETE" });
		if (!t.ok) throw Error(`Photo delete failed (${t.status})`);
		for (let t of ["full", "thumb"]) {
			let n = `${e}:${t}`, r = this.photoObjectUrls.get(n);
			r && (URL.revokeObjectURL(r), this.photoObjectUrls.delete(n));
		}
	}
	async getPhotoUrl(e, t = "full") {
		let n = `${e}:${t}`, r = this.photoObjectUrls.get(n);
		if (r) return r;
		let i = await this.authenticatedFetch(`/api/${Gt}/photos/${encodeURIComponent(e)}?size=${t}`);
		if (!i.ok) throw Error(`Failed to fetch photo (${i.status})`);
		let a = await i.blob(), o = URL.createObjectURL(a);
		return this.photoObjectUrls.set(n, o), o;
	}
	async askAi(e) {
		return this.hass.callWS({
			type: `${Gt}/flower/ask_ai`,
			flower_id: e.flower_id,
			language: e.language,
			apply_care_info: e.apply_care_info ?? !0
		});
	}
	listMoistureSensors() {
		let e = this.hass.states ?? {}, t = [];
		for (let n of Object.values(e)) {
			if (!n.entity_id.startsWith("sensor.")) continue;
			let e = n.attributes.device_class, r = n.attributes.unit_of_measurement;
			if (!(e === "moisture" || e === "humidity" || r === "%" || n.entity_id.includes("moisture"))) continue;
			let i = typeof n.attributes.friendly_name == "string" ? n.attributes.friendly_name : n.entity_id;
			t.push({
				entity_id: n.entity_id,
				friendly_name: i,
				state: n.state,
				unit_of_measurement: typeof r == "string" ? r : void 0
			});
		}
		return t.sort((e, t) => e.friendly_name.localeCompare(t.friendly_name));
	}
}, R = ":host,.fm-root{width:100%;height:100%;font-family:var(--paper-font-body1_-_font-family,-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif);box-sizing:border-box;flex-direction:column;display:flex}.fm-root *,.fm-root :before,.fm-root :after{box-sizing:border-box}.fm-root[data-theme=light]{--fm-bg:var(--primary-background-color,#f4f6f4);--fm-surface:var(--card-background-color,#fff);--fm-surface-elevated:var(--secondary-background-color,#eef2ee);--fm-text:var(--primary-text-color,#1b241d);--fm-text-muted:var(--secondary-text-color,#5c6b5f);--fm-primary:var(--primary-color,#2f7d4e);--fm-primary-contrast:#fff;--fm-divider:var(--divider-color,#1b241d1f);--fm-shadow:0 1px 3px #00000014;--fm-status-ok:#2e8b57;--fm-status-ok-bg:#2e8b571f;--fm-status-due:#c97a00;--fm-status-due-bg:#c97a0024;--fm-status-overdue:#c62828;--fm-status-overdue-bg:#c628281f;--fm-status-unknown:#6b7280;--fm-status-unknown-bg:#6b72801f}.fm-root[data-theme=dark]{--fm-bg:var(--primary-background-color,#111614);--fm-surface:var(--card-background-color,#1a211e);--fm-surface-elevated:var(--secondary-background-color,#232d28);--fm-text:var(--primary-text-color,#ebf2ec);--fm-text-muted:var(--secondary-text-color,#9fb0a3);--fm-primary:var(--primary-color,#52b77a);--fm-primary-contrast:#0d1510;--fm-divider:var(--divider-color,#ebf2ec24);--fm-shadow:0 2px 6px #00000059;--fm-status-ok:#4ade80;--fm-status-ok-bg:#4ade8029;--fm-status-due:#fbbf24;--fm-status-due-bg:#fbbf2429;--fm-status-overdue:#f87171;--fm-status-overdue-bg:#f871712e;--fm-status-unknown:#9ca3af;--fm-status-unknown-bg:#9ca3af29}.fm-root{background:var(--fm-bg);color:var(--fm-text)}.fm-topbar{background:var(--fm-surface);border-bottom:1px solid var(--fm-divider);box-shadow:var(--fm-shadow);z-index:10;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:10px 16px;display:flex}.fm-topbar-group{flex-wrap:wrap;align-items:center;gap:10px;display:flex}.fm-brand{letter-spacing:-.01em;align-items:center;gap:8px;font-size:15px;font-weight:650;display:flex}.fm-brand-icon{color:var(--fm-primary);align-items:center;display:inline-flex}.fm-dev-badge{background:var(--fm-surface-elevated);color:var(--fm-text-muted);border:1px solid var(--fm-divider);border-radius:999px;padding:2px 7px;font-size:11px;font-weight:600}.fm-tabs{background:var(--fm-surface-elevated);border:1px solid var(--fm-divider);border-radius:10px;align-items:center;gap:2px;padding:3px;display:inline-flex}.fm-tab{color:var(--fm-text-muted);cursor:pointer;background:0 0;border:none;border-radius:7px;align-items:center;gap:6px;padding:6px 12px;font-size:13px;font-weight:550;transition:background .15s,color .15s;display:inline-flex}.fm-tab:hover{color:var(--fm-text)}.fm-tab[aria-selected=true]{background:var(--fm-primary);color:var(--fm-primary-contrast)}.fm-floor-picker{align-items:center;gap:6px;display:inline-flex}.fm-select{background:var(--fm-surface-elevated);color:var(--fm-text);border:1px solid var(--fm-divider);cursor:pointer;border-radius:8px;padding:6px 10px;font-size:13px;font-weight:500}.fm-btn{border:1px solid var(--fm-divider);background:var(--fm-surface-elevated);color:var(--fm-text);cursor:pointer;border-radius:8px;align-items:center;gap:6px;padding:6px 10px;font-size:13px;font-weight:500;transition:border-color .15s,background .15s;display:inline-flex}.fm-btn:hover{border-color:var(--fm-primary)}.fm-btn-primary{background:var(--fm-primary);color:var(--fm-primary-contrast);border-color:#0000}.fm-btn-primary:hover{opacity:.92}.fm-pill{border-radius:999px;align-items:center;gap:5px;padding:3px 9px;font-size:12px;font-weight:600;display:inline-flex}.fm-pill-ok{color:var(--fm-status-ok);background:var(--fm-status-ok-bg)}.fm-pill-due_soon{color:var(--fm-status-due);background:var(--fm-status-due-bg)}.fm-pill-overdue{color:var(--fm-status-overdue);background:var(--fm-status-overdue-bg)}.fm-pill-unknown,.fm-pill-empty{color:var(--fm-status-unknown);background:var(--fm-status-unknown-bg)}.fm-main{flex-direction:column;flex:1;gap:20px;padding:20px;display:flex;overflow:auto}.fm-banner{background:var(--fm-surface);border:1px solid var(--fm-divider);box-shadow:var(--fm-shadow);border-radius:14px;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;padding:18px 20px;display:flex}.fm-banner h1{margin:0 0 4px;font-size:18px;font-weight:650}.fm-banner p{color:var(--fm-text-muted);margin:0;font-size:13px}.fm-metrics{flex-wrap:wrap;gap:12px;display:flex}.fm-metric{background:var(--fm-surface-elevated);border:1px solid var(--fm-divider);border-radius:10px;min-width:92px;padding:8px 14px}.fm-metric-value{font-size:18px;font-weight:700}.fm-metric-label{color:var(--fm-text-muted);text-transform:uppercase;letter-spacing:.04em;font-size:11px}.fm-grid{grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;display:grid}.fm-card{background:var(--fm-surface);border:1px solid var(--fm-divider);box-shadow:var(--fm-shadow);border-radius:12px;flex-direction:column;gap:10px;padding:14px 16px;display:flex}.fm-card-header{justify-content:space-between;align-items:flex-start;gap:8px;display:flex}.fm-card-title{margin:0;font-size:15px;font-weight:650}.fm-card-sub{color:var(--fm-text-muted);margin:2px 0 0;font-size:12px}.fm-card-meta{color:var(--fm-text-muted);flex-wrap:wrap;gap:10px;font-size:12px;display:flex}.fm-error{background:var(--fm-status-overdue-bg);color:var(--fm-status-overdue);border-radius:10px;padding:12px 16px;font-size:13px;font-weight:500}.fm-empty{color:var(--fm-text-muted);text-align:center;background:var(--fm-surface);border:1px dashed var(--fm-divider);border-radius:12px;padding:24px;font-size:14px}.fm-inline-form{align-items:center;gap:4px;display:inline-flex}.fm-input{border:1px solid var(--fm-divider);background:var(--fm-surface-elevated);width:100%;color:var(--fm-text);border-radius:7px;padding:6px 9px;font-family:inherit;font-size:13px}.fm-input:focus{outline:2px solid var(--fm-primary);outline-offset:-1px}.fm-input-compact{width:140px;padding:5px 8px}.fm-input-num{flex-shrink:0;width:74px}.fm-btn-icon{padding:6px 7px}.fm-btn:disabled{opacity:.42;cursor:not-allowed}.fm-btn-active{border-color:var(--fm-primary);color:var(--fm-primary)}.fm-btn-danger{color:var(--fm-status-overdue);border-color:var(--fm-status-overdue-bg)}.fm-btn-danger:hover{border-color:var(--fm-status-overdue);background:var(--fm-status-overdue-bg)}.fm-error-bar{background:var(--fm-status-overdue-bg);color:var(--fm-status-overdue);border-bottom:1px solid var(--fm-divider);padding:8px 16px;font-size:13px;font-weight:500}.fm-editor-shell{flex-direction:column;flex:1;min-height:0;display:flex;overflow:hidden}.fm-editor-toolbar{background:var(--fm-surface);border-bottom:1px solid var(--fm-divider);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 16px;display:flex}.fm-toolbar-group{flex-wrap:wrap;align-items:center;gap:6px;display:flex}.fm-toolbar-divider{background:var(--fm-divider);width:1px;height:20px;margin:0 2px}.fm-toolbar-hint{min-width:180px;color:var(--fm-text-muted);text-align:center;flex:1;font-size:12px}.fm-live-length-badge{background:var(--fm-primary);color:var(--fm-primary-contrast);border-radius:999px;padding:3px 10px;font-weight:600;display:inline-block}.fm-zoom-label{color:var(--fm-text-muted);text-align:center;min-width:42px;font-size:12px;font-weight:600}.fm-editor-workspace{flex:1;min-height:0;display:flex;overflow:hidden}.fm-canvas-wrap{background:var(--fm-bg);flex:1;min-width:0;min-height:0;position:relative;overflow:hidden}.fm-canvas{-webkit-user-select:none;user-select:none;touch-action:none;width:100%;height:100%;display:block}.fm-cursor-select{cursor:grab}.fm-cursor-room,.fm-cursor-wall,.fm-cursor-flower{cursor:crosshair}.fm-grid-major{stroke:var(--fm-divider);stroke-width:1px}.fm-grid-minor{stroke:var(--fm-divider);stroke-width:.6px;stroke-opacity:.45}.fm-grid-label{fill:var(--fm-text-muted);opacity:.7;font-size:10px}.fm-room-poly{fill:var(--fm-surface-elevated);fill-opacity:.72;stroke:#0000;cursor:pointer;transition:fill-opacity .12s}.fm-root[data-theme=dark] .fm-room-poly{fill-opacity:.16}.fm-room-poly:hover{fill-opacity:.88}.fm-root[data-theme=dark] .fm-room-poly:hover{fill-opacity:.25}.fm-room-selected{stroke:var(--fm-primary);stroke-width:2px;stroke-dasharray:6 4}.fm-room-label{fill:var(--fm-text);font-size:13px;font-weight:650}.fm-room-area-label{fill:var(--fm-text-muted);font-size:11px}.fm-wall-line{stroke:var(--fm-text);opacity:.85;cursor:pointer}.fm-wall-line:hover{stroke:var(--fm-primary)}.fm-wall-selected{stroke:var(--fm-primary);opacity:1}.fm-dim-pill{fill:var(--fm-surface);stroke:var(--fm-divider);stroke-width:1px}.fm-dim-label{fill:var(--fm-text);font-size:10px;font-weight:600}.fm-vertex-handle{fill:var(--fm-surface);stroke:var(--fm-text);stroke-width:1.5px;cursor:move}.fm-vertex-handle:hover{fill:var(--fm-primary);stroke:var(--fm-primary)}.fm-flower-node{cursor:grab}.fm-flower-circle{fill:var(--fm-surface);fill-opacity:.92;stroke-width:3px}.fm-flower-selected{stroke-width:4px;filter:drop-shadow(0 0 6px var(--fm-primary))}.fm-flower-core{opacity:.85}.fm-flower-label{fill:var(--fm-text);font-size:11px;font-weight:600}.fm-preview-wall{stroke:var(--fm-primary);stroke-width:3px;stroke-dasharray:7 5}.fm-preview-dot{fill:var(--fm-primary)}.fm-preview-room{fill:var(--fm-primary);fill-opacity:.14;stroke:var(--fm-primary);stroke-width:2px;stroke-dasharray:6 4}.fm-preview-flower{fill:var(--fm-primary);fill-opacity:.18;stroke:var(--fm-primary);stroke-width:2px;stroke-dasharray:5 4}.fm-preview-label{fill:var(--fm-primary);font-size:12px;font-weight:700}.fm-inspector{background:var(--fm-surface);border-left:1px solid var(--fm-divider);flex-direction:column;flex-shrink:0;width:280px;display:flex;overflow-y:auto}.fm-inspector-section{border-bottom:1px solid var(--fm-divider);flex-direction:column;gap:10px;padding:14px 16px;display:flex}.fm-inspector-heading-row{justify-content:space-between;align-items:center;gap:8px;display:flex}.fm-inspector-heading{text-transform:uppercase;letter-spacing:.05em;color:var(--fm-text-muted);font-size:12px;font-weight:700}.fm-inspector-stats{grid-template-columns:repeat(3,1fr);gap:8px;display:grid}.fm-inspector-stats>div{background:var(--fm-surface-elevated);border:1px solid var(--fm-divider);border-radius:8px;flex-direction:column;align-items:center;padding:8px;display:flex}.fm-inspector-stats strong{font-size:16px}.fm-inspector-stats span{color:var(--fm-text-muted);font-size:11px}.fm-inspector-form{flex-direction:column;gap:10px;display:flex}.fm-inspector-kv{color:var(--fm-text-muted);justify-content:space-between;align-items:center;font-size:12px;display:flex}.fm-inspector-kv strong{color:var(--fm-text)}.fm-inspector-muted{color:var(--fm-text-muted);margin:0;font-size:12px;line-height:1.45}.fm-field{color:var(--fm-text-muted);flex-direction:column;gap:4px;font-size:12px;display:flex}.fm-field-row{grid-template-columns:1fr 1fr;gap:8px;display:grid}.fm-checkbox-row{color:var(--fm-text);cursor:pointer;align-items:center;gap:8px;font-size:12px;display:flex}.fm-range-row{align-items:center;gap:8px;display:flex}.fm-range-row input[type=range]{flex:1}.fm-inspector-actions{flex-direction:column;gap:8px;display:flex}.fm-inspector-footer{border-bottom:none;margin-top:auto}@media (width<=760px){.fm-editor-workspace{flex-direction:column}.fm-inspector{border-left:none;border-top:1px solid var(--fm-divider);width:100%;max-height:240px}}.fm-quickmenu-backdrop{z-index:40;background:0 0;position:fixed;inset:0}.fm-quickmenu{z-index:45;background:var(--fm-surface);width:268px;max-width:calc(100vw - 24px);color:var(--fm-text);border:1px solid var(--fm-divider);border-radius:14px;flex-direction:column;gap:10px;padding:12px;display:flex;position:fixed;box-shadow:0 12px 32px #00000038}.fm-quickmenu-header{border-bottom:1px solid var(--fm-divider);justify-content:space-between;align-items:flex-start;gap:8px;padding-bottom:8px;display:flex}.fm-quickmenu-title{margin:0;font-size:14px;font-weight:650;line-height:1.25}.fm-quickmenu-sub{color:var(--fm-text-muted);margin:2px 0 0;font-size:12px}.fm-quickmenu-actions{flex-direction:column;gap:4px;display:flex}.fm-quickmenu-btn{width:100%;color:var(--fm-text);text-align:left;cursor:pointer;background:0 0;border:none;border-radius:9px;align-items:center;gap:8px;padding:8px 10px;font-size:13px;font-weight:500;transition:background .12s;display:flex}.fm-quickmenu-btn:hover:not(:disabled){background:var(--fm-surface-elevated)}.fm-quickmenu-btn:disabled{opacity:.55;cursor:default}.fm-quickmenu-btn-primary{background:var(--fm-primary);color:var(--fm-primary-contrast);font-weight:600}.fm-quickmenu-btn-primary:hover:not(:disabled){background:var(--fm-primary);filter:brightness(1.06)}.fm-quickmenu-btn-danger{color:var(--fm-status-overdue)}.fm-quickmenu-divider{background:var(--fm-divider);height:1px;margin:4px 0}.fm-quickmenu-size-row{color:var(--fm-text-muted);justify-content:space-between;align-items:center;gap:8px;padding:4px 6px;font-size:12px;display:flex}.fm-quickmenu-stepper{align-items:center;gap:6px;display:inline-flex}.fm-quickmenu-rename{flex-direction:column;gap:6px;display:flex}.fm-quickmenu-rename-actions{gap:6px;display:flex}.fm-drawer-backdrop{z-index:50;background:#0000005c;justify-content:flex-end;display:flex;position:fixed;inset:0}.fm-drawer{background:var(--fm-bg);width:440px;max-width:100vw;height:100%;color:var(--fm-text);border-left:1px solid var(--fm-divider);flex-direction:column;display:flex;overflow:hidden;box-shadow:-8px 0 32px #00000040}.fm-drawer-header{background:var(--fm-surface);border-bottom:1px solid var(--fm-divider);justify-content:space-between;align-items:flex-start;gap:10px;padding:16px 18px 14px;display:flex}.fm-drawer-title-row{flex-wrap:wrap;align-items:center;gap:8px;display:flex}.fm-drawer-title{margin:0;font-size:18px;font-weight:700;line-height:1.2}.fm-drawer-sub{color:var(--fm-text-muted);flex-wrap:wrap;align-items:center;gap:8px;margin:4px 0 0;font-size:12.5px;display:flex}.fm-drawer-body{flex-direction:column;flex:1;gap:16px;padding:16px 18px 28px;display:flex;overflow-y:auto}.fm-drawer-section{background:var(--fm-surface);border:1px solid var(--fm-divider);border-radius:14px;flex-direction:column;gap:10px;padding:14px;display:flex}.fm-drawer-section-header{justify-content:space-between;align-items:center;gap:8px;display:flex}.fm-drawer-section-title{text-transform:uppercase;letter-spacing:.04em;color:var(--fm-text-muted);margin:0;font-size:13px;font-weight:700}.fm-btn-ai{border:1px solid var(--fm-primary);background:var(--fm-status-ok-bg);color:var(--fm-primary);cursor:pointer;border-radius:999px;align-items:center;gap:6px;padding:6px 11px;font-size:12.5px;font-weight:650;transition:filter .14s,background .14s;display:inline-flex}.fm-btn-ai:hover:not(:disabled){background:var(--fm-primary);color:var(--fm-primary-contrast)}.fm-btn-ai:disabled{opacity:.6;cursor:default}.fm-suggestion-chip{border:1px dashed var(--fm-primary);background:var(--fm-status-ok-bg);color:var(--fm-text);cursor:pointer;border-radius:10px;align-self:flex-start;align-items:center;gap:6px;padding:6px 10px;font-size:12.5px;font-weight:550;display:inline-flex}.fm-suggestion-chip:hover{background:var(--fm-primary);color:var(--fm-primary-contrast)}.fm-care-card{background:var(--fm-surface);border:1px solid var(--fm-primary);border-radius:16px;flex-direction:column;gap:10px;padding:16px;display:flex;box-shadow:0 6px 20px #2f7d4e1f}.fm-care-summary{color:var(--fm-text);margin:0;font-size:13.5px;line-height:1.5}.fm-care-grid{grid-template-columns:1fr;gap:8px;display:grid}.fm-care-row{background:var(--fm-surface-elevated);border-radius:10px;align-items:flex-start;gap:8px;padding:8px 10px;font-size:12.5px;line-height:1.4;display:flex}.fm-care-row-label{color:var(--fm-text);min-width:68px;font-weight:650}.fm-care-empty{text-align:center;flex-direction:column;align-items:center;gap:8px;padding:12px 8px;display:flex}.fm-care-empty h4{margin:0;font-size:14px}.fm-care-empty p{color:var(--fm-text-muted);max-width:310px;margin:0;font-size:12.5px}.fm-photo-hero{aspect-ratio:16/10;background:var(--fm-surface-elevated);border:1px solid var(--fm-divider);border-radius:12px;justify-content:center;align-items:center;width:100%;display:flex;position:relative;overflow:hidden}.fm-photo-hero img{object-fit:cover;width:100%;height:100%;display:block}.fm-photo-hero-empty{text-align:center;color:var(--fm-text-muted);flex-direction:column;align-items:center;gap:8px;padding:16px;font-size:12.5px;display:flex}.fm-photo-hero-overlay{justify-content:space-between;align-items:center;gap:8px;display:flex;position:absolute;bottom:8px;left:8px;right:8px}.fm-photo-date-badge{color:#fff;background:#000000a6;border-radius:999px;padding:3px 8px;font-size:11px;font-weight:550}.fm-photo-health-note{background:var(--fm-status-ok-bg);color:var(--fm-text);border-radius:10px;align-items:flex-start;gap:8px;padding:8px 10px;font-size:12.5px;line-height:1.4;display:flex}.fm-photo-strip{gap:8px;padding-bottom:4px;display:flex;overflow-x:auto}.fm-photo-thumb{background:var(--fm-surface-elevated);cursor:pointer;border:2px solid #0000;border-radius:9px;flex:0 0 64px;height:64px;padding:0;position:relative;overflow:hidden}.fm-photo-thumb-active{border-color:var(--fm-primary)}.fm-photo-thumb img{object-fit:cover;width:100%;height:100%;display:block}.fm-photo-thumb-dot{background:var(--fm-primary);border-radius:999px;width:7px;height:7px;position:absolute;top:4px;right:4px;box-shadow:0 0 0 1.5px #fff}.fm-form-grid{grid-template-columns:1fr 1fr;gap:10px;display:grid}.fm-form-field{color:var(--fm-text-muted);flex-direction:column;gap:4px;font-size:12px;display:flex}.fm-form-field-full{grid-column:1/-1}.fm-water-row{align-items:center;gap:8px;display:flex}.fm-water-row .fm-input{flex:1}.fm-history-list{flex-direction:column;gap:6px;margin:0;padding:0;list-style:none;display:flex}.fm-history-item{background:var(--fm-surface-elevated);border-radius:10px;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;font-size:12.5px;display:flex}.fm-history-note{color:var(--fm-text-muted);margin-top:2px;font-size:11.5px;display:block}.fm-spin{animation:.9s linear infinite fm-spin-kf}@keyframes fm-spin-kf{0%{transform:rotate(0)}to{transform:rotate(360deg)}}.fm-card-clickable{cursor:pointer;transition:border-color .14s,transform .12s}.fm-card-clickable:hover{border-color:var(--fm-primary)}.fm-icon-btn{border:1px solid var(--fm-divider);background:var(--fm-surface-elevated);width:28px;height:28px;color:var(--fm-text);cursor:pointer;border-radius:8px;justify-content:center;align-items:center;padding:0;transition:background .12s,border-color .12s;display:inline-flex}.fm-icon-btn:hover:not(:disabled){border-color:var(--fm-primary);color:var(--fm-primary)}.fm-icon-btn:disabled{opacity:.5;cursor:default}", qt = "flower-management-panel", Jt = class extends HTMLElement {
	_hass;
	_root = null;
	_mountPoint = null;
	_client = null;
	set hass(e) {
		this._hass = e, this._client ? this._client.setHass(e) : this._client = new Kt(e), this.render();
	}
	get hass() {
		return this._hass;
	}
	connectedCallback() {
		if (!this.shadowRoot) {
			let e = this.attachShadow({ mode: "open" }), t = document.createElement("style");
			t.textContent = R, e.appendChild(t);
			let n = document.createElement("div");
			n.style.width = "100%", n.style.height = "100%", e.appendChild(n), this._mountPoint = n;
		}
		!this._root && this._mountPoint && (this._root = (0, We.createRoot)(this._mountPoint)), this.render();
	}
	disconnectedCallback() {
		this._root?.unmount(), this._root = null, this._client?.dispose(), this._client = null;
	}
	render() {
		if (!this._root || !this._hass || !this._client) return;
		let e = this._hass.themes?.darkMode ? "dark" : "light", t = Rt(this._hass.locale?.language ?? this._hass.language);
		this._root.render(/* @__PURE__ */ (0, I.jsx)(y.StrictMode, { children: /* @__PURE__ */ (0, I.jsx)(Wt, {
			client: this._client,
			theme: e,
			language: t,
			isDevMode: !1
		}) }));
	}
};
customElements.get(qt) || customElements.define(qt, Jt);
export { Jt as FlowerManagementPanelElement };
