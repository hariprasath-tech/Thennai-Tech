import { NavLink } from 'react-router-dom';
import ConnectionBadge from './ConnectionBadge.jsx';
import logoIcon from '../assets/icon/thennai-rover-icon.svg';
import '../styles/connectivity.css';

const NAV_ITEMS = [
  { to: '/home', label: 'Home' },
  { to: '/drive', label: 'Drive' },
  { to: '/logs', label: 'Logs' },
  { to: '/assistant', label: 'Assistant' },
  { to: '/settings', label: 'Settings' },
  { to: '/login', label: 'Account' },
];

export default function AppHeader() {
  return (
    <header className="app-header">
      <div className="app-header__inner">
        <div className="app-header__top">
          <NavLink to="/home" className="app-header__brand">
            <img className="app-header__logo" src={logoIcon} alt="" />
            <span>Thennai Rover</span>
          </NavLink>

          <ConnectionBadge />
        </div>

        <nav className="app-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `app-nav__link ${isActive ? 'app-nav__link--active' : ''}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
