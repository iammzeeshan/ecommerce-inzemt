import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

const ScrollToTop = () => {
    const location = useLocation();

    useLayoutEffect(() => {
        const previous = window.history.scrollRestoration;
        window.history.scrollRestoration = "manual";
        return () => { window.history.scrollRestoration = previous; };
    }, []);

    useLayoutEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        if (!location.hash) return undefined;
        const frame = window.requestAnimationFrame(() => {
            let id;
            try { id = decodeURIComponent(location.hash.slice(1)); }
            catch { return; }
            document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [location.key, location.pathname, location.search, location.hash]);

    return null;
};

export default ScrollToTop;

