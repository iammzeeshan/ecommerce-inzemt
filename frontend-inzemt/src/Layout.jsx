import { Outlet } from "react-router-dom";
import Header from "./components/Header/Header";
import Footer from "./components/Footer/Footer";
import CartDrawer from "./components/Cart/Cart.jsx";
import { CartProvider } from "./context/CartProvider";
import { AuthProvider } from "./context/AuthContext";
import { WishlistProvider } from "./context/WishlistContext";

function Layout() {
    return (
        <AuthProvider>
            <CartProvider>
                <WishlistProvider>
                    <Header />
                    <Outlet />
                    <Footer />
                    <CartDrawer />
                </WishlistProvider>
            </CartProvider>
        </AuthProvider>
    );
}

export default Layout;
