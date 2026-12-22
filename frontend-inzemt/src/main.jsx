
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'

import './index.css'
import './App.css'
import 'remixicon/fonts/remixicon.css'
import Layout from './Layout.jsx'
import FAQ from './components/FAQ/FAQ.jsx'
import Shop from './components/Shop/Shop.jsx'
import Checkout from './components/Checkout/Checkout.jsx'
import HomePage from './components/HomePage/HomePage.jsx'
import About from './components/About/About.jsx'
import Contact from './components/Contact/Contact.jsx'
import Ingredients from './components/Ingredients/Ingredients.jsx'
import PrivacyPolicy from './components/PrivacyPolicy/PrivacyPolicy.jsx'
import TermsConditions from './components/TermsConditions/TermsConditions.jsx'
import Profile from './components/Profile/Profile.jsx'
import OrderDetails from './components/Profile/OrderDetails.jsx'
import Wishlist from './components/Wishlist/Wishlist.jsx'
import AdminDashboard from './components/Admin/AdminDashboard.jsx'

// The application entry point owns this route and does not use Fast Refresh.
// eslint-disable-next-line react-refresh/only-export-components
const ProductDetail = lazy(() => import('./components/ProductDetail/ProductDetail.jsx'))

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'about', element: <About /> },
      { path: 'shop', element: <Shop /> },
      { path: 'shop/:id', element: <Suspense fallback={<main role="status">Loading product…</main>}><ProductDetail /></Suspense> },
      { path: 'checkout', element: <Checkout /> },
      { path: 'ingredients', element: <Ingredients /> },
      { path: 'privacy', element: <PrivacyPolicy /> },
      { path: 'contact', element: <Contact /> },
      { path: 'terms', element: <TermsConditions /> },
      { path: 'faq', element: <FAQ /> },
      { path: 'profile', element: <Profile /> },
      { path: 'orders/:id', element: <OrderDetails /> },
      { path: 'wishlist', element: <Wishlist /> },
      { path: 'admin', element: <AdminDashboard /> },
    ],
  },
])

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)

