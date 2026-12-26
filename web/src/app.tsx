import { NavLink, Link, Route, Routes } from 'react-router';
import { Logo } from './components/logo.tsx';
import { formatDay } from './format.ts';
import { BatchPage } from './pages/batch-page.tsx';
import { BillPage } from './pages/bill-page.tsx';
import { BillingPage } from './pages/billing-page.tsx';
import { BillsPage } from './pages/bills-page.tsx';
import { NotFoundPage } from './pages/not-found-page.tsx';
import { ReceivePage } from './pages/receive-page.tsx';
import { ReturnsPage } from './pages/returns-page.tsx';
import { StockPage } from './pages/stock-page.tsx';
import { SuppliersPage } from './pages/suppliers-page.tsx';
import { TodayPage } from './pages/today-page.tsx';
import { useShopInfo } from './shop.ts';

const NAVIGATION = [
  { to: '/', text: 'Today' },
  { to: '/billing', text: 'Billing' },
  { to: '/bills', text: 'Bills' },
  { to: '/stock', text: 'Stock' },
  { to: '/returns', text: 'Returns' },
  { to: '/suppliers', text: 'Suppliers' },
];

export function App() {
  const shop = useShopInfo();
  return (
    <div className="shell">
      <a className="skip-link button" href="#content">
        Skip to the content
      </a>
      <header className="side">
        <Link to="/" className="brand">
          <Logo />
          Expiry First
        </Link>
        <nav className="nav" aria-label="Main">
          <ul>
            {NAVIGATION.map(({ to, text }) => (
              <li key={to}>
                <NavLink to={to} end={to === '/'}>
                  {text}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        {shop && (
          <div className="side-note stack-tight">
            {shop.sampleData && <span className="sample-tag">Made-up sample data</span>}
            <span className="wide-only">{formatDay(shop.today)}</span>
          </div>
        )}
      </header>
      <main id="content" className="main">
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/bills" element={<BillsPage />} />
          <Route path="/bills/:id" element={<BillPage />} />
          <Route path="/stock" element={<StockPage />} />
          <Route path="/stock/receive" element={<ReceivePage />} />
          <Route path="/stock/:id" element={<BatchPage />} />
          <Route path="/returns" element={<ReturnsPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}
