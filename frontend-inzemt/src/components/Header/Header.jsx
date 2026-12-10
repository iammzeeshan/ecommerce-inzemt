import { useCallback, useState } from "react";
import { NavLink } from "react-router-dom";
import { cloudinaryImages } from "../../data/cloudinaryImages";
import { useCart } from "../../context/useCart";
import { useAuth } from "../../context/AuthContext";
import { useWishlist } from "../../context/WishlistContext";
import SearchOverlay from "../Search/SearchOverlay";

function HeaderSearchButton({ onClick, open }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex items-center justify-center hover:text-[#FB9F36] transition-colors"
            aria-label="Search soaps"
            aria-expanded={open}
        >
            <i className="ri-search-2-line" aria-hidden="true"></i>
        </button>
    );
}

function HeaderCartButton({ itemCount, onClick }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="relative inline-flex items-center justify-center hover:text-[#FB9F36] transition-colors"
            aria-label={"Open cart, " + itemCount + (itemCount === 1 ? " item" : " items")}
        >
            <i className="ri-shopping-cart-line" aria-hidden="true"></i>
            <span className="absolute -right-2 -top-2 min-w-5 h-5 px-1 rounded-full bg-[#FB9F36] text-white text-[10px] leading-5 text-center">
                {itemCount}
            </span>
        </button>
    );
}

function HeaderWishlistLink({ count, onClick }) {
    return (
        <NavLink to="/wishlist" onClick={onClick} aria-label={"Wishlist, " + count + (count === 1 ? " saved product" : " saved products")} title="Wishlist" className="relative inline-flex items-center justify-center transition-colors hover:text-[#FB9F36]">
            <i className="ri-heart-line" aria-hidden="true"></i>
            {count > 0 && <span className="absolute -right-2 -top-2 min-w-5 h-5 rounded-full bg-[#FB9F36] px-1 text-center text-[10px] leading-5 text-white">{count}</span>}
        </NavLink>
    );
}

function Header() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const { itemCount, openCart } = useCart();
    const { session } = useAuth();
    const { items: wishlistItems } = useWishlist();

    const openSearch = useCallback(() => {
        setMenuOpen(false);
        setSearchOpen(true);
    }, []);
    const closeSearch = useCallback(() => setSearchOpen(false), []);

    const navLinkClass = ({ isActive }) =>
        "underline-offset-4 transition-all duration-200 " + (isActive ? "underline decoration-[#FB9F36]" : "");

    const links = [
        { name: "Home", path: "/", end: true },
        { name: "Shop", path: "/shop" },
        { name: "About Us", path: "/about" },
        { name: "Ingredients", path: "/ingredients" },
        { name: "Contact", path: "/contact" },
    ];
    const navLinks = session?.user?.role === "admin" ? [...links, { name: "Admin", path: "/admin" }] : links;

    const openMobileCart = () => {
        setMenuOpen(false);
        openCart();
    };

    return (
        <header id="navbar" className="sticky top-0 z-50 w-full bg-white/95 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-white/85">
            <nav className="flex items-center justify-between px-5 py-5 md:px-10">
                <NavLink to="/" onClick={() => setMenuOpen(false)}>
                    <img src={cloudinaryImages.logo} alt="INZEMT Logo" className="w-16 md:w-25" />
                </NavLink>

                <div className="hidden md:flex items-center gap-6 text-[15px] font-semibold text-[#565454]">
                    {navLinks.map((link) => (
                        <NavLink key={link.path} to={link.path} end={link.end} className={navLinkClass}>
                            {link.name}
                        </NavLink>
                    ))}
                </div>

                <div className="hidden md:flex items-center gap-4 text-2xl text-[#565454]">
                    <HeaderSearchButton onClick={openSearch} open={searchOpen} />
                    <HeaderCartButton itemCount={itemCount} onClick={openCart} />
                    <HeaderWishlistLink count={wishlistItems.length} />
                    <NavLink to="/profile" aria-label={session ? "Account for " + session.user.name : "Sign in or create an account"} title="Account" className="inline-flex items-center justify-center transition-colors hover:text-[#FB9F36]">
                        <i className={session ? "ri-user-fill" : "ri-user-line"} aria-hidden="true"></i>
                    </NavLink>
                </div>

                <button
                    type="button"
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="md:hidden text-2xl text-[#565454]"
                    aria-label="Toggle navigation"
                    aria-expanded={menuOpen}
                >
                    <i className={menuOpen ? "ri-close-line" : "ri-menu-line"} aria-hidden="true"></i>
                </button>
            </nav>

            {menuOpen && (
                <div className="md:hidden px-6 pb-6">
                    <div className="flex flex-col gap-5 text-[15px] font-semibold text-[#565454] pb-5">
                        {navLinks.map((link) => (
                            <NavLink
                                key={link.path}
                                to={link.path}
                                end={link.end}
                                className={navLinkClass}
                                onClick={() => setMenuOpen(false)}
                            >
                                {link.name}
                            </NavLink>
                        ))}
                    </div>
                    <div className="flex items-center justify-around gap-6 mt-6 pt-5 border-t border-gray-200 text-xl text-[#565454]">
                        <HeaderSearchButton onClick={openSearch} open={searchOpen} />
                        <HeaderCartButton itemCount={itemCount} onClick={openMobileCart} />
                        <HeaderWishlistLink count={wishlistItems.length} onClick={() => setMenuOpen(false)} />
                        <NavLink to="/profile" aria-label={session ? "Account for " + session.user.name : "Sign in or create an account"} title="Account" onClick={() => setMenuOpen(false)} className="inline-flex items-center justify-center transition-colors hover:text-[#FB9F36]">
                            <i className={session ? "ri-user-fill" : "ri-user-line"} aria-hidden="true"></i>
                        </NavLink>
                    </div>
                </div>
            )}

            <SearchOverlay open={searchOpen} onClose={closeSearch} />
        </header>
    );
}

export default Header;
