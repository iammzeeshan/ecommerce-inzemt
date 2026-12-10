
import { Link } from 'react-router-dom';
import { cloudinaryImages } from '../../data/cloudinaryImages';

function Footer() {
    return (
        <footer className="m-5  bg-[#F8F8F8] flex flex-row justify-around rounded-4xl overflow-hidden">

            <div className="mx-auto w-full max-w-7xl p-4 py-8">

                <div className="md:flex md:justify-between">
                    <div className="mb-6 md:mb-0">
                        <img
                            id="logo"
                            className="w-25"
                            src={cloudinaryImages.logo}
                            alt="Inzemt Logo"
                        />
                        <div className='px-2'>
                            <p className="text-gray-500 mt-3 text-sm">
                                Inspired by nature, created for everyday skincare. Discover the beauty of Orange, Papaya, Rose and Sandal.
                            </p>
                        </div>
                        <br />

                        <div id='address' className=''>

                        </div>
                    </div>

                    {/* Footer Links */}
                    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 sm:gap-6">

                        {/* Resources */}
                        <div>
                            <h2 className="mb-6 text-sm font-semibold text-gray-900 uppercase">
                                Resources
                            </h2>

                            <ul className="text-gray-500 font-medium space-y-4">
                                <li>
                                    <Link to="/" className="hover:text-[#FB9F36]">
                                        Home
                                    </Link>
                                </li>

                                <li>
                                    <Link to="/shop" className="hover:text-[#FB9F36]">
                                        Shop
                                    </Link>
                                </li>
                                <li>
                                    <Link to="/ingredients" className="hover:text-[#FB9F36]">
                                        Ingredients
                                    </Link>
                                </li>
                            </ul>
                        </div>

                        {/* Follow Us */}
                        <div>
                            <h2 className="mb-6 text-sm font-semibold text-gray-900 uppercase">
                                Follow Us
                            </h2>

                            <ul className="text-gray-500 font-medium space-y-4">

                                <li>
                                    <div className="flex gap-5 text-[18px] mt-4 sm:mt-0 text-gray-500">

                                        <a
                                            href="https://www.instagram.com/inzemtofficial"
                                            target="_blank"
                                            rel="noreferrer"
                                            aria-label="Instagram"
                                        >
                                            <i className="ri-instagram-fill hover:text-[#FB9F36]"></i>
                                        </a>
                                        <a
                                            href="https://www.youtube.com/inzemtofficial"
                                            target="_blank"
                                            rel="noreferrer"
                                            aria-label="Youtube"
                                        >
                                            <i class="ri-youtube-fill hover:text-[#FB9F36]"></i>
                                        </a>

                                    </div>
                                </li>
                            </ul>
                        </div>
                        <div>

                            {/* Contact Us */}
                            <h2 className="mb-6 text-sm font-semibold text-gray-900 uppercase">
                                Contact Us
                            </h2>

                            <ul className="text-gray-500 font-medium space-y-4">
                                Email:<p>support@inzemt.info</p>
                                Call us:
                                <p><a href="tel:+918229866583" className="hover:text-[#FB9F36]">+91 82298 66583</a></p>
                            </ul>
                        </div>

                        {/* Follow Us */}
                        <div>
                            <h2 className="mb-6 text-sm font-semibold text-gray-900 uppercase">
                                Help
                            </h2>

                            <ul className="text-gray-500 font-medium space-y-4">
                                <li>
                                    <Link to="/about" className="hover:text-[#FB9F36]">
                                        About Us
                                    </Link>
                                </li>
                                <li>
                                    <Link to="/contact" className="hover:text-[#FB9F36]">
                                        Contact Us
                                    </Link>
                                </li>
                                <li>
                                    <Link to="/faq" className="hover:text-[#FB9F36]">
                                        FAQ
                                    </Link>
                                </li>
                            </ul>
                        </div>

                        {/* Legal */}
                        <div>
                            <h2 className="mb-6 text-sm font-semibold text-gray-900 uppercase">
                                Legal
                            </h2>

                            <ul className="text-gray-500 font-medium space-y-4">
                                <li>
                                    <Link to="/privacy" className="hover:text-[#FB9F36]">
                                        Privacy Policy
                                    </Link>
                                </li>

                                <li>
                                    <Link to="/terms" className="hover:text-[#FB9F36]">
                                        Terms & Conditions
                                    </Link>
                                </li>
                            </ul>
                        </div>

                    </div>
                </div>

                {/* Divider */}
                <hr className="my-8 border-gray-200" />

                {/* Copyright & Social Icons */}
                <div className="sm:flex sm:items-center sm:justify-between">

                    <span className="text-sm text-gray-500">
                        © 2026{' '}
                        <Link to="/" className="hover:text-[#FB9F36] font-semibold">
                            Inzemt
                        </Link>
                        . All Rights Reserved.
                    </span>
                </div>

            </div>
        </footer >
    );
}

export default Footer;


