/**
 * tailnet-probe.js
 *
 * Detects whether the visitor can reach a tailnet-only service, then reveals
 * the matching view on the page.
 *
 * How it works:
 * - A fetch to PROBE_URL with a 4s timeout (AbortController).
 * - Reachable          -> <html data-tailnet="connected">, shows [data-tailnet-view="connected"]
 * - Unreachable/timeout -> <html data-tailnet="blocked">,  shows [data-tailnet-view="blocked"]
 *
 * The probe uses mode:'no-cors', so the server needs no CORS headers:
 * a successful (opaque) response still proves the service is reachable,
 * and any failure (network error or timeout) means "not on the tailnet".
 *
 * Note: 100.66.x.x (Tailscale CGNAT) is not routable on the public internet,
 * so non-tailnet visitors always hit the timeout path - that's the detection.
 */
(function () {
    'use strict';

    // Probe target must NOT send Cross-Origin-Resource-Policy: same-origin.
    // Chromium enforces CORP even on mode:'no-cors' fetches, so a CORP-protected
    // host would always report "blocked". `drive` is HTTPS and sends no CORP header.
    var PROBE_URL = 'https://drive.thedrivingheisenberg.com';
    var TIMEOUT_MS = 4000;

    var state = 'checking'; // 'checking' | 'connected' | 'blocked'
    var listeners = [];

    function setState(next) {
        if (next === state) return;
        state = next;

        // CSS hook for styling: html[data-tailnet="connected"] etc.
        document.documentElement.setAttribute('data-tailnet', state);

        // Reveal exactly the view that matches the current state.
        var views = document.querySelectorAll('[data-tailnet-view]');
        for (var i = 0; i < views.length; i++) {
            var el = views[i];
            el.hidden = el.getAttribute('data-tailnet-view') !== state;
        }

        for (var j = 0; j < listeners.length; j++) {
            try { listeners[j](state); } catch (e) { /* listener errors must not break the probe */ }
        }
    }

    /**
     * Run the probe. Returns a Promise that resolves to the resulting state
     * ('connected' or 'blocked'). Safe to call repeatedly (e.g. retry button).
     */
    function check() {
        setState('checking');

        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

        return fetch(PROBE_URL, {
            mode: 'no-cors',
            cache: 'no-store',
            signal: controller.signal
        }).then(
            function () {
                clearTimeout(timer);
                setState('connected');
                return state;
            },
            function () {
                clearTimeout(timer);
                setState('blocked');
                return state;
            }
        );
    }

    // Minimal public API: window.tailnetProbe.state, .check(), .onChange(fn)
    window.tailnetProbe = {
        get state() { return state; },
        check: check,
        onChange: function (fn) {
            if (typeof fn === 'function') listeners.push(fn);
        }
    };

    // Run automatically once the DOM is ready (script is loaded at end of <body>,
    // so the DOM is already parsed in the normal case).
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', check);
    } else {
        check();
    }
})();