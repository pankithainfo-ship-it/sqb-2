import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const money = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)

const readStoredCart = () => {
  try {
    return JSON.parse(localStorage.getItem('sqb-cart') || '[]')
  } catch {
    return []
  }
}

const readStoredGuestOrders = () => {
  try {
    const orders = JSON.parse(localStorage.getItem('sqb-guest-orders') || '[]')
    return Array.isArray(orders) ? orders : []
  } catch {
    return []
  }
}

const initialRoute = () => {
  const params = new URLSearchParams(window.location.search)
  return {
    page: params.get('view') || 'collections',
    productId: params.get('product'),
    orderId: params.get('order'),
  }
}

const trackingStages = [
  { status: 'confirmed', label: 'Order confirmed' },
  { status: 'preparing', label: 'Being prepared at the atelier' },
  { status: 'shipped', label: 'Handed to the courier' },
  { status: 'delivered', label: 'Delivered' },
]

const formatOrderDate = (date) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(date))

const orderStatusLabel = (status) =>
  trackingStages.find((stage) => stage.status === status)?.label || 'Order received'

const matchesOrderContact = (order, query) => {
  const search = query.trim()
  if (!search) return false

  if (search.includes('@')) {
    const email = (order.email || order.shippingAddress?.email || '').trim().toLowerCase()
    return email === search.toLowerCase()
  }

  const searchDigits = search.replace(/\D/g, '')
  const phoneDigits = String(order.phone || order.shippingAddress?.phone || '').replace(/\D/g, '')
  return searchDigits.length >= 5 && (
    phoneDigits === searchDigits
    || (searchDigits.length >= 10 && phoneDigits.length >= 10 && phoneDigits.slice(-10) === searchDigits.slice(-10))
  )
}

const emptyProfileForm = {
  firstName: '',
  lastName: '',
  phone: '',
  dateOfBirth: '',
  gender: '',
  addresses: [],
  defaultAddressId: '',
  marketingEmails: false,
}

const normalizeProfile = (profile) => ({
  ...profile,
  orderHistory: Array.isArray(profile.orderHistory) ? profile.orderHistory : [],
  addresses: profile.addresses.map((address, index) => ({
    ...address,
    id: address.id || `saved-address-${profile.id}-${index}`,
    label: address.label || 'home',
  })),
})

const profileToForm = (profile) => {
  const { addresses } = normalizeProfile(profile)
  const defaultAddress = addresses.find((address) => address.isDefault) || addresses[0]
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    phone: profile.phone,
    dateOfBirth: profile.dateOfBirth,
    gender: profile.gender,
    addresses,
    defaultAddressId: defaultAddress?.id || '',
    marketingEmails: profile.preferences.marketingEmails,
  }
}

const getDefaultAddress = (profile) =>
  profile.addresses.find((address) => address.isDefault) || profile.addresses[0]

const updateShippingFromProfile = (profile, setShipping, address = getDefaultAddress(profile)) => {
  setShipping((details) => ({
    ...details,
    email: profile.email,
    phone: profile.phone || details.phone,
    firstName: profile.firstName,
    lastName: profile.lastName,
    street: address ? [address.addressLine1, address.addressLine2].filter(Boolean).join(', ') : details.street,
    city: address?.city || details.city,
    state: address?.region || details.state,
    postal: address?.postalCode || details.postal,
    country: address?.country || details.country,
  }))
}

const requestAccount = async (options = {}) => {
  const { token, ...requestOptions } = options
  const response = await fetch('/api/account', {
    ...requestOptions,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'The account request failed.')
  return result
}

function Icon({ children, className = '' }) {
  return <span aria-hidden="true" className={`material-symbols-outlined ${className}`}>{children}</span>
}

function Header({ count, onNavigate, onBag, onAccount, onSignOut, accountProfile, accountButtonRef, search, setSearch, onSearch }) {
  return (
    <>
      <div className="announcement">Complimentary insured delivery on every atelier order</div>
      <header className="site-header">
        <div className="header-inner">
          <button className="brand" type="button" onClick={() => onNavigate('home')} aria-label="Style Queen Boutique home">
            <Icon className="brand-crown">crown</Icon>
            <span>Style Queen <i>Boutique</i></span>
          </button>
          <nav className="desktop-nav" aria-label="Primary navigation">
            <button type="button" onClick={() => onNavigate('home')}>Home</button>
            <button type="button" onClick={() => onNavigate('collections')}>Collections</button>
            <a href="#atelier">Our atelier</a>
            <a href="#contact">Contact</a>
            {accountProfile
              ? <button type="button" onClick={() => onNavigate('orders')}>Order history</button>
              : <button type="button" onClick={() => onNavigate('orders')}>Track order</button>}
          </nav>
          <div className="header-actions">
            <button className="icon-button search-toggle" type="button" onClick={onSearch} aria-label="Search">
              <Icon>search</Icon>
            </button>
            <button ref={accountButtonRef} className="icon-button account-button" type="button" onClick={onAccount} aria-label="Account information">
              <Icon>person</Icon>
            </button>
            <button className="bag-button" type="button" onClick={onBag}>
              <Icon>shopping_bag</Icon><span>Bag</span><b>{count}</b>
            </button>
          </div>
        </div>
        {accountProfile && (
          <div className="signed-in-status" aria-live="polite">
            Signed in as <strong>{accountProfile.firstName} {accountProfile.lastName}</strong>
            <span>{accountProfile.email}</span>
            <button className="text-button signed-in-signout" type="button" onClick={onSignOut}>Sign out</button>
          </div>
        )}
        {search && (
          <form className="search-bar" onSubmit={(event) => { event.preventDefault(); onNavigate('collections', { q: search }) }}>
            <Icon>search</Icon>
            <input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search our collections..." aria-label="Search products" />
            <button className="text-button" type="submit">Search</button>
            <button className="icon-button" type="button" onClick={onSearch} aria-label="Close search"><Icon>close</Icon></button>
          </form>
        )}
      </header>
    </>
  )
}

function AccountAccessForm({
  signInType,
  setSignInType,
  accountMode,
  setAccountMode,
  credentials,
  onCredentialsChange,
  error,
  saving,
  onSubmit,
  onAdminSubmit,
  onClearError,
  autoFocus = false,
}) {
  const changeMode = (mode) => {
    setAccountMode(mode)
    onClearError()
  }

  return (
    <>
      <div className="account-tabs account-role-tabs" role="tablist" aria-label="Sign-in type">
        <button type="button" role="tab" aria-selected={signInType === 'customer'} className={signInType === 'customer' ? 'active' : ''} onClick={() => { setSignInType('customer'); onClearError() }}>Customer</button>
        <button type="button" role="tab" aria-selected={signInType === 'admin'} className={signInType === 'admin' ? 'active' : ''} onClick={() => { setSignInType('admin'); setAccountMode('login'); onClearError() }}>Admin</button>
      </div>
      {signInType === 'customer' && (
        <div className="account-tabs" role="tablist" aria-label="Customer account options">
          <button type="button" role="tab" aria-selected={accountMode === 'login'} className={accountMode === 'login' ? 'active' : ''} onClick={() => changeMode('login')}>Sign in</button>
          <button type="button" role="tab" aria-selected={accountMode === 'register'} className={accountMode === 'register' ? 'active' : ''} onClick={() => changeMode('register')}>Create account</button>
        </div>
      )}
      <p className="account-auth-intro">{signInType === 'admin'
        ? 'Sign in to manage products and store details.'
        : accountMode === 'register'
          ? 'Create your account to save your profile and delivery details.'
          : 'Sign in to view and update your customer profile.'}</p>
      <form className="account-form" onSubmit={signInType === 'admin' ? onAdminSubmit : onSubmit}>
        {signInType === 'customer' && accountMode === 'register' && <div className="account-form-grid">
          <label>First name<input name="firstName" value={credentials.firstName} onChange={onCredentialsChange} required maxLength="80" autoComplete="given-name" /></label>
          <label>Last name<input name="lastName" value={credentials.lastName} onChange={onCredentialsChange} required maxLength="80" autoComplete="family-name" /></label>
        </div>}
        <label>{signInType === 'admin' ? 'Admin email address' : 'Email address'}<input name="email" type="email" value={credentials.email} onChange={onCredentialsChange} required maxLength="254" autoComplete="email" autoFocus={autoFocus && accountMode === 'login'} /></label>
        <label>Password<input name="password" type="password" value={credentials.password} onChange={onCredentialsChange} required minLength={signInType === 'customer' && accountMode === 'register' ? 8 : undefined} maxLength="128" autoComplete={signInType === 'customer' && accountMode === 'register' ? 'new-password' : 'current-password'} />{signInType === 'customer' && accountMode === 'register' && <span className="field-hint">Use at least 8 characters.</span>}</label>
        {error && <p className="account-error" role="alert" aria-live="assertive">{error}</p>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? accountMode === 'register' && signInType === 'customer' ? 'Creating account…' : 'Signing in…' : signInType === 'admin' ? 'Admin sign in' : accountMode === 'register' ? 'Create account' : 'Sign in'} {!saving && <Icon>arrow_forward</Icon>}</button>
        {signInType === 'customer' && <p className="account-local-note"><Icon>lock</Icon> Passwords are stored as secure hashes in a separate local JSON file. This demo is intended for local use only.</p>}
      </form>
    </>
  )
}

function AccountLoginModal(props) {
  const { onClose, accountMode, ...formProps } = props
  return (
    <div className="account-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="account-modal account-login-modal" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
        <div className="account-modal-heading">
          <div>
            <p className="eyebrow">{formProps.signInType === 'admin' ? 'Store management' : 'Your atelier account'}</p>
            <h2 id="account-modal-title">{formProps.signInType === 'admin' ? 'Admin sign in' : accountMode === 'register' ? 'Create your account' : 'Welcome back'}</h2>
          </div>
          <button className="icon-button account-modal-close" type="button" onClick={onClose} aria-label="Close sign-in window"><Icon>close</Icon></button>
        </div>
        <div className="account-auth account-modal-form">
          <AccountAccessForm {...formProps} accountMode={accountMode} />
        </div>
      </section>
    </div>
  )
}

function Footer({ onNavigate }) {
  return (
    <footer className="site-footer" id="contact">
      <div className="footer-inner">
        <div className="footer-brand">
          <div className="footer-wordmark">Style Queen <i>Boutique</i></div>
          <p>Considered design. Exceptional craft. Pieces made to be treasured.</p>
          <span>418 Mercer Promenade, Suite 2B<br />Tuesday – Sunday, 10:00 AM – 7:00 PM</span>
        </div>
        <div><h3>Explore</h3><button onClick={() => onNavigate('collections')}>All collections</button><a href="#atelier">Our atelier</a></div>
        <div><h3>Client care</h3><a href="mailto:hello@stylequeenatelier.com">Get in touch</a><a href="#contact">Shipping & returns</a></div>
        <div className="footer-note"><span>THE ATELIER LETTER</span><p>A little inspiration, delivered occasionally.</p><a href="mailto:hello@stylequeenatelier.com">Join our list <Icon>arrow_forward</Icon></a></div>
      </div>
      <div className="footer-bottom"><span>© 2026 Style Queen Boutique</span><span>Made with care in New York</span></div>
    </footer>
  )
}

function ProductCard({ product, onOpen, onAdd }) {
  return (
    <article className="product-card">
      <div className="product-photo">
        <button className="product-photo-link" type="button" onClick={() => onOpen(product.id)} aria-label={`View ${product.name}`}>
          <img src={product.images[0]} alt={product.name} loading="lazy" />
        </button>
        {product.badge && <span className="product-badge">{product.badge}</span>}
        <button className="quick-add" type="button" onClick={() => onAdd(product)}><Icon>add</Icon> Quick add</button>
      </div>
      <div className="product-card-copy">
        <div><p className="eyebrow">{product.category}</p><button className="product-name" type="button" onClick={() => onOpen(product.id)}>{product.name}</button><p className="product-material">{product.material}</p></div>
        <span className="product-price">{money(product.price)}</span>
      </div>
      <button className="quick-add-mobile" type="button" onClick={() => onAdd(product)}>Add to bag <Icon>arrow_forward</Icon></button>
    </article>
  )
}

function CollectionFilterSection({ title, children }) {
  return (
    <details className="collection-filter-section">
      <summary><span>{title}</span><Icon>expand_more</Icon></summary>
      <div className="collection-filter-options">{children}</div>
    </details>
  )
}

function CollectionFilterOption({ label, checked, onChange, count, type = 'checkbox', name }) {
  return (
    <label className="collection-filter-option">
      <input type={type} name={name} checked={checked} onChange={onChange} />
      <span>{label}</span>
      {count !== undefined && <small>{count}</small>}
    </label>
  )
}

function OrderSummary({ cart, catalog, onCheckout, compact = false }) {
  const rows = cart.map((item) => ({ ...item, product: catalog.products.find((product) => product.id === item.productId) })).filter((item) => item.product)
  const subtotal = rows.reduce((total, item) => total + item.product.price * item.qty, 0)
  return (
    <aside className={`order-summary ${compact ? 'compact-summary' : ''}`}>
      <h2>{compact ? 'In your bag' : 'Order summary'}</h2>
      {rows.length ? (
        <div className="summary-items">
          {rows.map(({ product, qty, size }) => (
            <div className="summary-item" key={`${product.id}-${size}`}>
              <img src={product.images[0]} alt="" />
              <div><strong>{product.name}</strong><span>{product.colors[0].name} · Size {size} · Qty {qty}</span></div>
              <b>{money(product.price * qty)}</b>
            </div>
          ))}
        </div>
      ) : <p className="muted">Your bag is waiting for something lovely.</p>}
      <div className="summary-line"><span>Subtotal</span><span>{money(subtotal)}</span></div>
      <div className="summary-line"><span>Insured atelier courier</span><span className="complimentary">Complimentary</span></div>
      <div className="summary-total"><strong>Estimated total</strong><strong>{money(subtotal)}</strong></div>
      {!compact && <button className="button button-primary full-button" type="button" disabled={!rows.length} onClick={onCheckout}>Continue to checkout <Icon>arrow_forward</Icon></button>}
      <p className="summary-footnote"><Icon>verified</Icon> Signature garment box · Complimentary 14-day returns</p>
    </aside>
  )
}

function OrderCard({ order, onTrack, catalog }) {
  const itemCount = order.items.reduce((count, item) => count + (item.quantity || item.qty || 0), 0)
  return (
    <article className="order-history-card">
      <div className="order-history-card-heading">
        <div><span className="eyebrow">Order {order.number}</span><p>{formatOrderDate(order.createdAt)}</p></div>
        <span className="order-status-badge">{orderStatusLabel(order.status)}</span>
      </div>
      <p className="order-history-summary">{itemCount} {itemCount === 1 ? 'item' : 'items'} · {money(order.total)}</p>
      <div className="order-history-items">{order.items.slice(0, 3).map((item, index) => {
        const product = catalog.products.find((entry) => entry.id === item.productId)
        const image = item.image || product?.images[0]
        const productName = item.productName || product?.name || item.productId
        return (
          <div className="order-history-item" key={`${order.id}-${item.productId}-${index}`}>
            {image ? <img src={image} alt="" loading="lazy" /> : <span className="order-history-image-placeholder"><Icon>checkroom</Icon></span>}
            <span>{productName} · {item.size} · Qty {item.quantity || item.qty}</span>
          </div>
        )
      })}{order.items.length > 3 && <span className="order-history-more">+ {order.items.length - 3} more items</span>}</div>
      <button className="button button-outline order-track-button" type="button" onClick={() => onTrack(order.id)}>
        Track order <Icon>arrow_forward</Icon>
      </button>
    </article>
  )
}

function OrderTracking({ order, onBack }) {
  const activeStage = trackingStages.findIndex((stage) => stage.status === order.status)
  return (
    <section className="order-tracking-panel">
      <div className="order-tracking-heading">
        <div><p className="eyebrow">Tracking order {order.number}</p><h2>{orderStatusLabel(order.status)}</h2></div>
        <button className="text-button" type="button" onClick={onBack}>Back to all orders</button>
      </div>
      <p className="tracking-demo-note"><Icon>info</Icon> Demo tracking status only. Live carrier updates are not connected in this prototype.</p>
      <ol className="tracking-timeline">
        {trackingStages.map((stage, index) => {
          const event = order.statusTimeline?.find((entry) => entry.status === stage.status)
          const complete = index <= activeStage
          return (
            <li className={complete ? 'tracking-step complete' : 'tracking-step'} key={stage.status}>
              <span className="tracking-step-marker">{complete ? <Icon>check</Icon> : index + 1}</span>
              <div><strong>{stage.label}</strong><span>{event?.timestamp ? formatOrderDate(event.timestamp) : 'Awaiting update'}</span></div>
            </li>
          )
        })}
      </ol>
      <div className="tracking-reference">
        <span>Carrier tracking</span>
        <strong>{order.tracking?.trackingNumber || 'Tracking number assigned when dispatched'}</strong>
      </div>
    </section>
  )
}

const productDetailHighlights = [
  { name: 'highlights.color', label: 'Color' },
  { name: 'highlights.fabric', label: 'Fabric' },
  { name: 'highlights.type', label: 'Type' },
  { name: 'highlights.length', label: 'Length' },
]

const productDetailAttributes = [
  { name: 'neckCollar', label: 'Neck / Collar' },
  { name: 'sleeveLength', label: 'Sleeve length' },
  { name: 'sleeveStyling', label: 'Sleeve styling' },
  { name: 'printOrPatternType', label: 'Print or pattern type' },
  { name: 'pattern', label: 'Pattern' },
  { name: 'surfaceStyling', label: 'Surface styling' },
  { name: 'netQuantity', label: 'Net quantity' },
  { name: 'genericName', label: 'Generic name' },
  { name: 'countryOfOrigin', label: 'Country of origin' },
]

const ratingBreakdownFields = [
  { name: 'excellent', label: 'Excellent' },
  { name: 'veryGood', label: 'Very good' },
  { name: 'good', label: 'Good' },
  { name: 'average', label: 'Average' },
  { name: 'poor', label: 'Poor' },
]

const emptyProductDetails = (product) => ({
  productId: product.id,
  highlights: {
    color: product.colors[0]?.name || '',
    fabric: product.material || '',
    type: product.category || '',
    length: '',
  },
  additionalDetails: Object.fromEntries(productDetailAttributes.map(({ name }) => [name, ''])),
  seller: { name: '', rating: '', ratingsCount: '' },
  ratingSummary: {
    rating: '',
    ratingsCount: '',
    reviewsCount: '',
    breakdown: Object.fromEntries(ratingBreakdownFields.map(({ name }) => [name, ''])),
  },
  reviews: [],
  benefits: ['Lowest Price', 'Cash on Delivery', '7-day Returns'],
})

const productDetailsToForm = (product, savedDetails) => {
  const defaults = emptyProductDetails(product)
  const details = savedDetails || {}
  const summary = { ...defaults.ratingSummary, ...details.ratingSummary }
  summary.breakdown = { ...defaults.ratingSummary.breakdown, ...details.ratingSummary?.breakdown }
  return {
    ...defaults,
    ...details,
    highlights: { ...defaults.highlights, ...details.highlights },
    additionalDetails: { ...defaults.additionalDetails, ...details.additionalDetails },
    seller: { ...defaults.seller, ...details.seller },
    ratingSummary: summary,
    reviews: (details.reviews || []).map((review) => ({
      ...review,
      rating: review.rating ?? '',
      helpfulCount: review.helpfulCount ?? '',
      photosText: (review.photos || []).join('\n'),
    })),
    benefitsText: (details.benefits || defaults.benefits).join(', '),
  }
}

function ProductDetails({
  product,
  editable = false,
  adminToken = '',
  accountToken = '',
  accountProfile = null,
  onNavigate,
  onDetailsChange,
}) {
  const [details, setDetails] = useState(null)
  const [form, setForm] = useState(() => productDetailsToForm(product))
  const [editing, setEditing] = useState(editable)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reviewForm, setReviewForm] = useState({ rating: '5', text: '', photosText: '' })
  const [reviewSaving, setReviewSaving] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [reviewNotice, setReviewNotice] = useState('')

  useEffect(() => {
    let active = true
    fetch(`/api/product-details?productId=${encodeURIComponent(product.id)}`)
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load product details.')
        return result.details
      })
      .then((savedDetails) => {
        if (!active) return
        setDetails(savedDetails)
        setForm(productDetailsToForm(product, savedDetails))
      })
      .catch((loadError) => {
        if (active) setError(`Could not load saved product details: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [product])

  const updateField = (path, value) => {
    const keys = path.split('.')
    setForm((current) => {
      const updated = { ...current }
      let target = updated
      let source = current
      keys.slice(0, -1).forEach((key) => {
        target[key] = { ...source[key] }
        target = target[key]
        source = source[key]
      })
      target[keys[keys.length - 1]] = value
      return updated
    })
  }

  const updateReview = (index, field, value) => {
    setForm((current) => ({
      ...current,
      reviews: current.reviews.map((review, reviewIndex) => reviewIndex === index
        ? { ...review, [field]: value }
        : review),
    }))
  }

  const saveDetails = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    const payload = {
      productId: product.id,
      highlights: form.highlights,
      additionalDetails: form.additionalDetails,
      seller: form.seller,
      ratingSummary: form.ratingSummary,
      reviews: form.reviews.map(({ photosText, ...review }) => ({
        ...review,
        photos: photosText.split(/\r?\n/).map((photo) => photo.trim()).filter(Boolean),
      })),
      benefits: form.benefitsText.split(',').map((benefit) => benefit.trim()).filter(Boolean),
    }

    try {
      const response = await fetch('/api/product-details', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The server rejected the product details.')
      setDetails(result.details)
      setForm(productDetailsToForm(product, result.details))
      onDetailsChange?.(result.details)
      setEditing(false)
      setNotice('Product details saved to the JSON file.')
    } catch (saveError) {
      setError(`Could not save product details: ${saveError.message}`)
    } finally {
      setSaving(false)
    }
  }

  const submitCustomerReview = async (event) => {
    event.preventDefault()
    setReviewError('')
    setReviewNotice('')
    setReviewSaving(true)

    try {
      const response = await fetch('/api/product-reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accountToken}`,
        },
        body: JSON.stringify({
          productId: product.id,
          rating: reviewForm.rating,
          text: reviewForm.text,
          photos: reviewForm.photosText.split(/\r?\n/).map((photo) => photo.trim()).filter(Boolean),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The server rejected your review.')
      setDetails(result.details)
      setForm(productDetailsToForm(product, result.details))
      onDetailsChange?.(result.details)
      setReviewForm({ rating: '5', text: '', photosText: '' })
      setReviewNotice('Thank you. Your review has been submitted.')
    } catch (submitError) {
      setReviewError(submitError.message)
    } finally {
      setReviewSaving(false)
    }
  }

  const addReview = () => {
    setForm((current) => ({
      ...current,
      reviews: [...current.reviews, {
        reviewer: '',
        rating: '',
        postedOn: '',
        text: '',
        helpfulCount: '',
        photosText: '',
      }],
    }))
  }

  const ratingRows = ratingBreakdownFields.map(({ name, label }) => ({
    label,
    count: Number(details?.ratingSummary?.breakdown?.[name] || 0),
  }))
  const maximumRatingCount = Math.max(...ratingRows.map(({ count }) => count), 1)

  return (
    <section className="product-details-section">
      <div className="product-details-heading">
        <div><p className="eyebrow">The finer details</p><h2>Product highlights & reviews</h2></div>
        {editable && <button className="button button-outline" type="button" onClick={() => setEditing((isEditing) => !isEditing)} disabled={loading}>
          <Icon>{editing ? 'close' : 'edit'}</Icon> {editing ? 'Close editor' : 'Edit details'}
        </button>}
      </div>
      {loading ? <p className="product-details-message">Loading product details…</p> : (
        <>
          {error && <p className="product-details-error" role="alert">{error}</p>}
          {notice && <p className="product-details-success" role="status">{notice}</p>}
          {editable && editing && (
            <form className="product-details-form" onSubmit={saveDetails}>
              <fieldset>
                <legend>Product highlights</legend>
                <div className="product-details-form-grid">
                  {productDetailHighlights.map(({ name, label }) => <label key={name}>{label}<input name={name} value={name.split('.').reduce((value, key) => value[key], form)} onChange={(event) => updateField(name, event.target.value)} maxLength="120" /></label>)}
                </div>
              </fieldset>
              <fieldset>
                <legend>Additional details</legend>
                <div className="product-details-form-grid">
                  {productDetailAttributes.map(({ name, label }) => <label key={name}>{label}<input name={name} value={form.additionalDetails[name]} onChange={(event) => updateField(`additionalDetails.${name}`, event.target.value)} maxLength="160" /></label>)}
                </div>
              </fieldset>
              <fieldset>
                <legend>Seller details</legend>
                <div className="product-details-form-grid">
                  <label>Seller name<input value={form.seller.name} onChange={(event) => updateField('seller.name', event.target.value)} maxLength="120" /></label>
                  <label>Seller rating (out of 5)<input type="number" min="0" max="5" step="0.1" value={form.seller.rating} onChange={(event) => updateField('seller.rating', event.target.value)} /></label>
                  <label>Seller ratings count<input type="number" min="0" step="1" value={form.seller.ratingsCount} onChange={(event) => updateField('seller.ratingsCount', event.target.value)} /></label>
                </div>
              </fieldset>
              <fieldset>
                <legend>Product ratings</legend>
                <div className="product-details-form-grid">
                  <label>Average rating (out of 5)<input type="number" min="0" max="5" step="0.1" value={form.ratingSummary.rating} onChange={(event) => updateField('ratingSummary.rating', event.target.value)} /></label>
                  <label>Total ratings<input type="number" min="0" step="1" value={form.ratingSummary.ratingsCount} onChange={(event) => updateField('ratingSummary.ratingsCount', event.target.value)} /></label>
                  <label>Total reviews<input type="number" min="0" step="1" value={form.ratingSummary.reviewsCount} onChange={(event) => updateField('ratingSummary.reviewsCount', event.target.value)} /></label>
                  {ratingBreakdownFields.map(({ name, label }) => <label key={name}>{label} ratings<input type="number" min="0" step="1" value={form.ratingSummary.breakdown[name]} onChange={(event) => updateField(`ratingSummary.breakdown.${name}`, event.target.value)} /></label>)}
                </div>
              </fieldset>
              <fieldset>
                <legend>Customer reviews</legend>
                {form.reviews.map((review, index) => (
                  <div className="product-review-form" key={`review-${index}`}>
                    <div className="product-details-form-grid">
                      <label>Reviewer name<input value={review.reviewer} onChange={(event) => updateReview(index, 'reviewer', event.target.value)} maxLength="120" /></label>
                      <label>Rating (out of 5)<input type="number" min="0" max="5" step="0.1" value={review.rating} onChange={(event) => updateReview(index, 'rating', event.target.value)} /></label>
                      <label>Posted on<input value={review.postedOn} onChange={(event) => updateReview(index, 'postedOn', event.target.value)} placeholder="23 Dec 2025" maxLength="40" /></label>
                      <label>Helpful count<input type="number" min="0" step="1" value={review.helpfulCount} onChange={(event) => updateReview(index, 'helpfulCount', event.target.value)} /></label>
                      <label className="wide-field">Review<textarea rows="3" value={review.text} onChange={(event) => updateReview(index, 'text', event.target.value)} maxLength="2000" /></label>
                      <label className="wide-field">Review photo URLs <span className="field-hint">One URL per line, up to 5</span><textarea rows="2" value={review.photosText} onChange={(event) => updateReview(index, 'photosText', event.target.value)} /></label>
                    </div>
                    <button className="text-button" type="button" onClick={() => setForm((current) => ({ ...current, reviews: current.reviews.filter((_, reviewIndex) => reviewIndex !== index) }))}>Remove review</button>
                  </div>
                ))}
                <button className="button button-outline" type="button" onClick={addReview}><Icon>add</Icon> Add a review</button>
              </fieldset>
              <fieldset>
                <legend>Shopping benefits</legend>
                <label className="wide-field">Benefits <span className="field-hint">Separate each benefit with a comma</span><input value={form.benefitsText} onChange={(event) => updateField('benefitsText', event.target.value)} maxLength="500" /></label>
              </fieldset>
              <div className="product-details-form-actions">
                <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving details…' : 'Save product details'} {!saving && <Icon>save</Icon>}</button>
                <button className="text-button" type="button" onClick={() => { setForm(productDetailsToForm(product, details)); setEditing(false) }} disabled={saving}>Cancel</button>
              </div>
            </form>
          )}
          <div className="product-detail-panels">
            <section className="product-detail-card">
              <h3>Product Highlights</h3>
              <div className="product-highlight-grid">
                {productDetailHighlights.map(({ name, label }) => {
                  const value = name.split('.').reduce((entry, key) => entry?.[key], details?.highlights)
                  return value && <div key={name}><span>{label}</span><strong>{value}</strong></div>
                })}
              </div>
              <h4>Additional Details</h4>
              <dl className="additional-details-list">
                {productDetailAttributes.map(({ name, label }) => details?.additionalDetails?.[name] && <div key={name}><dt>{label}</dt><dd>{details.additionalDetails[name]}</dd></div>)}
              </dl>
              {!details && <p className="product-details-message">Add product highlights and specifications using the form above.</p>}
            </section>
            <section className="product-detail-card seller-card">
              <h3>Sold By</h3>
              <strong>{details?.seller?.name || 'Seller details not added'}</strong>
              {details?.seller?.rating !== null && details?.seller?.rating !== undefined && <p>{details.seller.rating} ★ · {(details.seller.ratingsCount || 0).toLocaleString()} Ratings</p>}
            </section>
            <section className="product-detail-card product-rating-card">
              <h3>Product Ratings & Reviews</h3>
              <div className="product-rating-overview">
                <strong>{details?.ratingSummary?.rating ?? '—'} <span>★</span></strong>
                <p>{(details?.ratingSummary?.ratingsCount || 0).toLocaleString()} Ratings<br />{(details?.ratingSummary?.reviewsCount || 0).toLocaleString()} Reviews</p>
              </div>
              <div className="rating-breakdown">
                {ratingRows.map(({ label, count }) => <div key={label}><span>{label}</span><div className="rating-bar"><i style={{ width: `${count / maximumRatingCount * 100}%` }} /></div><b>{count.toLocaleString()}</b></div>)}
              </div>
              {details?.reviews?.map((review, index) => (
                <article className="customer-review" key={`${review.reviewer}-${index}`}>
                  <div className="customer-review-heading"><strong>{review.reviewer || 'Customer'}</strong><span>{review.rating ?? '—'} ★</span></div>
                  {review.postedOn && <p className="customer-review-date">Posted on {review.postedOn}</p>}
                  {review.text && <p>{review.text}</p>}
                  {review.photos?.length > 0 && <div className="customer-review-photos">{review.photos.map((photo) => <img key={photo} src={photo} alt={`Review by ${review.reviewer || 'customer'}`} loading="lazy" />)}</div>}
                  {review.helpfulCount > 0 && <span className="customer-review-helpful">Helpful ({review.helpfulCount})</span>}
                </article>
              ))}
              {(!details?.reviews?.length) && <p className="product-details-message">No customer reviews have been added.</p>}
              {!editable && (
                <section className="customer-review-entry">
                  <h4>Write a review</h4>
                  {accountToken ? (
                    <form className="product-review-form" onSubmit={submitCustomerReview}>
                      <p className="reviewing-as">Reviewing as {accountProfile ? `${accountProfile.firstName} ${accountProfile.lastName}` : 'signed-in customer'}</p>
                      <label>Rating
                        <select value={reviewForm.rating} onChange={(event) => setReviewForm((current) => ({ ...current, rating: event.target.value }))} required>
                          <option value="5">5 - Excellent</option>
                          <option value="4">4 - Very good</option>
                          <option value="3">3 - Good</option>
                          <option value="2">2 - Average</option>
                          <option value="1">1 - Poor</option>
                        </select>
                      </label>
                      <label>Your review
                        <textarea rows="4" value={reviewForm.text} onChange={(event) => setReviewForm((current) => ({ ...current, text: event.target.value }))} minLength="5" maxLength="2000" required />
                      </label>
                      <label>Photo URLs <span className="field-hint">Optional; one HTTP(S) URL per line, up to 5</span>
                        <textarea rows="2" value={reviewForm.photosText} onChange={(event) => setReviewForm((current) => ({ ...current, photosText: event.target.value }))} />
                      </label>
                      {reviewError && <p className="product-details-error" role="alert">{reviewError}</p>}
                      {reviewNotice && <p className="product-details-success" role="status">{reviewNotice}</p>}
                      <button className="button button-primary" type="submit" disabled={reviewSaving}>{reviewSaving ? 'Submitting review…' : 'Submit review'}</button>
                    </form>
                  ) : (
                    <div className="review-sign-in">
                      <p>Sign in to your account to submit a review.</p>
                      <button className="button button-outline" type="button" onClick={() => onNavigate?.('account')}>Sign in to review</button>
                    </div>
                  )}
                </section>
              )}
            </section>
          </div>
          {details?.benefits?.length > 0 && <div className="product-benefits">{details.benefits.map((benefit) => <span key={benefit}><Icon>check_circle</Icon>{benefit}</span>)}</div>}
        </>
      )}
    </section>
  )
}

const emptyCatalogProductForm = {
  id: '',
  sku: '',
  name: '',
  price: '',
  category: '',
  material: '',
  description: '',
  imagesText: '',
  colorsText: '',
  sizesText: '',
  badge: '',
  isNew: false,
  specificationsText: '',
}

const slugifyProductName = (name) =>
  name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100)

function AdminPage({ catalog, onProductAdded, token, setToken, onAdminSignIn }) {
  const [productId, setProductId] = useState(catalog.products[0]?.id || '')
  const [activeTab, setActiveTab] = useState('overview')
  const [productDetails, setProductDetails] = useState({})
  const [detailsLoading, setDetailsLoading] = useState(true)
  const [detailsError, setDetailsError] = useState('')
  const [checkedToken, setCheckedToken] = useState('')
  const loading = Boolean(token) && checkedToken !== token
  const [authenticated, setAuthenticated] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [productForm, setProductForm] = useState(emptyCatalogProductForm)
  const [productFormError, setProductFormError] = useState('')
  const [productFormNotice, setProductFormNotice] = useState('')
  const selectedProduct = catalog.products.find((product) => product.id === productId)

  useEffect(() => {
    if (!token) return undefined

    let active = true
    fetch('/api/admin/session', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Admin session has expired.')
        return result
      })
      .then(() => {
        if (active) {
          setDetailsLoading(true)
          setAuthenticated(true)
          setCheckedToken(token)
        }
      })
      .catch((sessionError) => {
        if (!active) return
        sessionStorage.removeItem('sqb-admin-token')
        setToken('')
        setAuthenticated(false)
        setError(sessionError.message)
        setCheckedToken(token)
      })
      .finally(() => {
        if (active) setCheckedToken(token)
      })
    return () => { active = false }
  }, [token, setToken])

  useEffect(() => {
    if (!authenticated) return undefined
    let active = true
    Promise.all(catalog.products.map(async (product) => {
      const response = await fetch(`/api/product-details?productId=${encodeURIComponent(product.id)}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || `Could not load details for ${product.name}.`)
      return [product.id, result.details]
    }))
      .then((records) => {
        if (active) setProductDetails(Object.fromEntries(records.filter(([, details]) => details)))
      })
      .catch((loadError) => {
        if (active) setDetailsError(`Could not load dashboard details: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setDetailsLoading(false)
      })
    return () => { active = false }
  }, [authenticated, catalog])

  const signOut = async () => {
    try {
      const response = await fetch('/api/admin/session', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('The server could not end the admin session.')
    } catch (signOutError) {
      setError(`Could not sign out: ${signOutError.message}`)
    } finally {
      sessionStorage.removeItem('sqb-admin-token')
      setToken('')
      setAuthenticated(false)
      setProductDetails({})
    }
  }

  const reviews = catalog.products.flatMap((product) =>
    (productDetails[product.id]?.reviews || []).map((review, index) => ({
      ...review,
      productId: product.id,
      productName: product.name,
      key: review.id || `${product.id}-${review.reviewer}-${index}`,
    })))
  const totals = catalog.products.reduce((summary, product) => {
    const ratings = productDetails[product.id]?.ratingSummary || {}
    const ratingCount = Number(ratings.ratingsCount) || 0
    return {
      ratingCount: summary.ratingCount + ratingCount,
      weightedRating: summary.weightedRating + ((Number(ratings.rating) || 0) * ratingCount),
      reviewCount: summary.reviewCount + (Number(ratings.reviewsCount) || 0),
    }
  }, { ratingCount: 0, weightedRating: 0, reviewCount: 0 })
  const averageRating = totals.ratingCount ? (totals.weightedRating / totals.ratingCount).toFixed(1) : '—'
  const chooseProduct = (id) => {
    setProductId(id)
    setActiveTab('products')
  }

  const submitNewProduct = async (event) => {
    event.preventDefault()
    setProductFormError('')
    setProductFormNotice('')
    setSaving(true)

    const parseRows = (value, label) => value.split(/\r?\n/).map((row) => row.trim()).filter(Boolean).map((row) => {
      const [first, ...rest] = row.split('|')
      if (!first?.trim() || !rest.join('|').trim()) {
        throw new Error(`Enter each ${label} as “name | value”, one per line.`)
      }
      return [first.trim(), rest.join('|').trim()]
    })

    try {
      const product = {
        id: productForm.id,
        sku: productForm.sku,
        name: productForm.name,
        price: productForm.price,
        category: productForm.category,
        material: productForm.material,
        description: productForm.description,
        images: productForm.imagesText.split(/\r?\n/).map((image) => image.trim()).filter(Boolean),
        colors: parseRows(productForm.colorsText, 'color').map(([name, hex]) => ({ name, hex })),
        sizes: productForm.sizesText.split(',').map((size) => size.trim()).filter(Boolean),
        badge: productForm.badge,
        isNew: productForm.isNew,
        specifications: parseRows(productForm.specificationsText, 'specification').map(([label, value]) => ({ label, value })),
      }
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(product),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The server rejected this product.')
      onProductAdded(result.product)
      setProductForm(emptyCatalogProductForm)
      setProductFormNotice(`${result.product.name} was saved to public/products.json.`)
    } catch (submitError) {
      setProductFormError(submitError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="page-main admin-page">
      <div className="breadcrumbs"><span>Admin</span></div>
      {/* <section className="account-heading">
        <p className="eyebrow">Store management</p>
        <h1>{authenticated ? 'Manage product details' : 'Admin sign in'}</h1>
        <p>Product highlights, seller details, ratings, and benefits are managed here.</p>
      </section> */}
      {loading ? <div className="account-loading"><span className="loader" /><p>Checking admin access…</p></div> : authenticated ? (
        <section className="admin-content">
          <div className="admin-dashboard-heading">
            <div><p className="eyebrow">Store overview</p><h2>Welcome to your dashboard</h2></div>
            <button className="text-button" type="button" onClick={signOut}>Sign out</button>
          </div>
          <nav className="admin-tabs" aria-label="Admin dashboard sections">
            {[['overview', 'Overview'], ['products', 'Products'], ['add-product', 'Add product'], ['reviews', 'Reviews']].map(([tab, label]) => (
              <button key={tab} type="button" className={activeTab === tab ? 'active' : ''} aria-current={activeTab === tab ? 'page' : undefined} onClick={() => setActiveTab(tab)}>{label}</button>
            ))}
          </nav>
          {detailsError && <p className="product-details-error" role="alert">{detailsError}</p>}
          {activeTab === 'overview' && (
            <>
              <div className="admin-stat-grid">
                <article><span>Products</span><strong>{catalog.products.length}</strong><Icon>inventory_2</Icon></article>
                <article><span>Customer reviews</span><strong>{detailsLoading ? '…' : totals.reviewCount.toLocaleString()}</strong><Icon>rate_review</Icon></article>
                <article><span>Ratings</span><strong>{detailsLoading ? '…' : totals.ratingCount.toLocaleString()}</strong><Icon>star</Icon></article>
                <article><span>Average rating</span><strong>{detailsLoading ? '…' : averageRating}</strong><Icon>reviews</Icon></article>
              </div>
              <div className="admin-dashboard-grid">
                <section className="admin-dashboard-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">Catalog</p><h3>Products</h3></div><button className="text-button" type="button" onClick={() => setActiveTab('products')}>Manage all</button></div>
                  {catalog.products.slice(0, 4).map((product) => (
                    <article className="admin-product-row" key={product.id}>
                      <img src={product.images[0]} alt="" />
                      <div><strong>{product.name}</strong><span>{product.category} · {productDetails[product.id]?.ratingSummary?.rating ?? '—'} ★</span></div>
                      <button className="text-button" type="button" onClick={() => chooseProduct(product.id)}>Edit</button>
                    </article>
                  ))}
                </section>
                <section className="admin-dashboard-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">Latest feedback</p><h3>Recent reviews</h3></div><button className="text-button" type="button" onClick={() => setActiveTab('reviews')}>View all</button></div>
                  {detailsLoading ? <p className="product-details-message">Loading reviews…</p> : reviews.length ? reviews.slice(-4).reverse().map((review) => (
                    <article className="admin-review-row" key={review.key}>
                      <div><strong>{review.reviewer || 'Customer'}</strong><span>{review.productName} · {review.rating} ★</span></div>
                      <p>{review.text}</p>
                    </article>
                  )) : <p className="product-details-message">No customer reviews yet.</p>}
                </section>
              </div>
            </>
          )}
          {activeTab === 'products' && (
            <>
              <label className="admin-product-select">Product
                <select value={productId} onChange={(event) => setProductId(event.target.value)}>
                  {catalog.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
              </label>
              {selectedProduct && (
                <ProductDetails
                  key={selectedProduct.id}
                  product={selectedProduct}
                  editable
                  adminToken={token}
                  onDetailsChange={(details) => setProductDetails((current) => ({ ...current, [details.productId]: details }))}
                />
              )}
            </>
          )}
          {activeTab === 'add-product' && (
            <section className="admin-add-product">
              <div className="admin-panel-heading"><div><p className="eyebrow">Catalog management</p><h3>Add a product</h3></div></div>
              <p className="product-details-message">Only signed-in administrators can add products. Saved products are added to the storefront catalog.</p>
              <form className="product-details-form" onSubmit={submitNewProduct}>
                <fieldset>
                  <legend>Product information</legend>
                  <div className="product-details-form-grid">
                    <label>Product name<input value={productForm.name} onChange={(event) => {
                      const name = event.target.value
                      setProductForm((current) => ({
                        ...current,
                        name,
                        id: current.id === slugifyProductName(current.name) ? slugifyProductName(name) : current.id,
                      }))
                    }} required maxLength="160" /></label>
                    <label>Product ID<input value={productForm.id} onChange={(event) => setProductForm((current) => ({ ...current, id: event.target.value }))} required maxLength="100" pattern="[a-z0-9][a-z0-9-]*" /></label>
                    <label>SKU<input value={productForm.sku} onChange={(event) => setProductForm((current) => ({ ...current, sku: event.target.value }))} required maxLength="60" /></label>
                    <label>Price (INR)<input type="number" min="0.01" max="100000" step="0.01" value={productForm.price} onChange={(event) => setProductForm((current) => ({ ...current, price: event.target.value }))} required /></label>
                    <label>Category<select value={productForm.category} onChange={(event) => setProductForm((current) => ({ ...current, category: event.target.value }))} required>
                      <option value="">Select a category</option>
                      {catalog.collections.map((collection) => <option key={collection.id} value={collection.name}>{collection.name}</option>)}
                    </select></label>
                    <label>Material<input value={productForm.material} onChange={(event) => setProductForm((current) => ({ ...current, material: event.target.value }))} required maxLength="160" /></label>
                    <label className="wide-field">Description<textarea rows="4" value={productForm.description} onChange={(event) => setProductForm((current) => ({ ...current, description: event.target.value }))} required maxLength="2000" /></label>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Images, colors, and sizes</legend>
                  <div className="product-details-form-grid">
                    <label>Image paths or HTTP(S) URLs <span className="field-hint">One path or URL per line</span><textarea rows="3" value={productForm.imagesText} onChange={(event) => setProductForm((current) => ({ ...current, imagesText: event.target.value }))} placeholder="/images/product.jpg" required /></label>
                    <label>Colors <span className="field-hint">One color per line: Name | #hex</span><textarea rows="3" value={productForm.colorsText} onChange={(event) => setProductForm((current) => ({ ...current, colorsText: event.target.value }))} placeholder={'Garnet | #4e0425'} required /></label>
                    <label>Sizes <span className="field-hint">Comma-separated</span><input value={productForm.sizesText} onChange={(event) => setProductForm((current) => ({ ...current, sizesText: event.target.value }))} placeholder="XS, S, M, L, XL" required /></label>
                    <label>Product badge <span className="field-hint">Optional</span><input value={productForm.badge} onChange={(event) => setProductForm((current) => ({ ...current, badge: event.target.value }))} maxLength="60" /></label>
                    <label className="admin-new-arrival"><input type="checkbox" checked={productForm.isNew} onChange={(event) => setProductForm((current) => ({ ...current, isNew: event.target.checked }))} /> Mark as a new arrival</label>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Specifications</legend>
                  <label className="wide-field">Product specifications <span className="field-hint">One per line: Label | value</span><textarea rows="4" value={productForm.specificationsText} onChange={(event) => setProductForm((current) => ({ ...current, specificationsText: event.target.value }))} placeholder={'Composition | 100% silk\nCare | Specialist dry clean only'} /></label>
                </fieldset>
                {productFormError && <p className="product-details-error" role="alert">{productFormError}</p>}
                {productFormNotice && <p className="product-details-success" role="status">{productFormNotice}</p>}
                <div className="product-details-form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving product…' : 'Save product'} {!saving && <Icon>save</Icon>}</button></div>
              </form>
            </section>
          )}
          {activeTab === 'reviews' && (
            <section className="admin-reviews-panel">
              <div className="admin-panel-heading"><div><p className="eyebrow">Customer feedback</p><h3>All reviews</h3></div><span>{reviews.length} reviews</span></div>
              {detailsLoading ? <p className="product-details-message">Loading reviews…</p> : reviews.length ? reviews.slice().reverse().map((review) => (
                <article className="admin-review-card" key={review.key}>
                  <div className="admin-review-card-heading">
                    <div><strong>{review.reviewer || 'Customer'}</strong><span>{review.productName} · {review.postedOn || 'Recently'}</span></div>
                    <b>{review.rating} ★</b>
                  </div>
                  <p>{review.text}</p>
                  <button className="text-button" type="button" onClick={() => chooseProduct(review.productId)}>Manage product details</button>
                </article>
              )) : <p className="product-details-message">No customer reviews have been submitted.</p>}
            </section>
          )}
        </section>
      ) : (
        <section className="admin-login-card">
          <p>{error || 'Use the shared sign-in section to access store management.'}</p>
          <button className="button button-primary" type="button" onClick={onAdminSignIn}>Admin sign in <Icon>arrow_forward</Icon></button>
          <p className="admin-login-help">Admin credentials are stored in data/admin-credentials.json.</p>
        </section>
      )}
    </main>
  )
}

function App() {
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [route, setRoute] = useState(initialRoute)
  const [cart, setCart] = useState(readStoredCart)
  const [checkoutCart, setCheckoutCart] = useState(null)
  const [wishlist, setWishlist] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sqb-wishlist') || '[]') } catch { return [] }
  })
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [collectionFilters, setCollectionFilters] = useState({
    categories: [],
    genders: [],
    colors: [],
    materials: [],
    sizes: [],
    minPrice: '',
    maxPrice: '',
    minRating: 0,
    discountedOnly: false,
  })
  const [productRatingSummaries, setProductRatingSummaries] = useState({})
  const [ratingFilterError, setRatingFilterError] = useState('')
  const [sort, setSort] = useState('Featured')
  const [selectedSize, setSelectedSize] = useState('S')
  const [selectedColor, setSelectedColor] = useState(0)
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [galleryZoom, setGalleryZoom] = useState({ active: false, x: 50, y: 50 })
  const [notice, setNotice] = useState('')
  const [shipping, setShipping] = useState({ email: '', phone: '', firstName: '', lastName: '', street: '', city: '', state: '', postal: '', country: '' })
  const [shippingSaving, setShippingSaving] = useState(false)
  const [shippingError, setShippingError] = useState('')
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('sqb-admin-token') || '')
  const [accountToken, setAccountToken] = useState(() => sessionStorage.getItem('sqb-account-token') || '')
  const [accountProfile, setAccountProfile] = useState(null)
  const [accountForm, setAccountForm] = useState(emptyProfileForm)
  const [selectedShippingAddressId, setSelectedShippingAddressId] = useState('')
  const [accountCredentials, setAccountCredentials] = useState({ firstName: '', lastName: '', email: '', password: '' })
  const [signInType, setSignInType] = useState('customer')
  const [accountMode, setAccountMode] = useState('login')
  const [loginPopupOpen, setLoginPopupOpen] = useState(false)
  const accountButtonRef = useRef(null)
  const [personalDetailsOpen, setPersonalDetailsOpen] = useState(false)
  const personalDetailsButtonRef = useRef(null)
  const [accountLoading, setAccountLoading] = useState(() => Boolean(sessionStorage.getItem('sqb-account-token')))
  const [accountSaving, setAccountSaving] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [accountNotice, setAccountNotice] = useState('')
  const [placingOrder, setPlacingOrder] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [delivery, setDelivery] = useState('courier')
  const [paymentMethod, setPaymentMethod] = useState('card')
  const [order, setOrder] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('sqb-order') || 'null') } catch { return null }
  })
  const [guestOrders, setGuestOrders] = useState(() => readStoredGuestOrders().map((entry) => (
    entry.id === order?.id
      ? {
          ...entry,
          email: entry.email || order.email || order.shippingAddress?.email,
          phone: entry.phone || order.shippingAddress?.phone,
        }
      : entry
  )))
  const [orderLookup, setOrderLookup] = useState('')
  const [submittedOrderLookup, setSubmittedOrderLookup] = useState('')

  useEffect(() => {
    Promise.all([fetch('/catalog.json'), fetch('/products.json')])
      .then(async ([catalogResponse, productsResponse]) => {
        if (!catalogResponse.ok) throw new Error(`Catalog request failed (${catalogResponse.status})`)
        if (!productsResponse.ok) throw new Error(`Product data request failed (${productsResponse.status})`)
        const [catalogData, productData] = await Promise.all([
          catalogResponse.json(),
          productsResponse.json(),
        ])
        return { ...catalogData, products: productData.products }
      })
      .then(setCatalog)
      .catch((error) => setLoadError(error.message))
  }, [])

  useEffect(() => {
    if (!catalog) return undefined

    let active = true
    Promise.all(catalog.products.map(async (product) => {
      const response = await fetch(`/api/product-details?productId=${encodeURIComponent(product.id)}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || `Could not load rating for ${product.name}.`)
      return [product.id, Number(result.details?.ratingSummary?.rating) || 0]
    }))
      .then((records) => {
        if (!active) return
        setProductRatingSummaries(Object.fromEntries(records))
        setRatingFilterError('')
      })
      .catch((error) => {
        if (active) setRatingFilterError(error.message)
      })

    return () => { active = false }
  }, [catalog])

  useEffect(() => {
    localStorage.setItem('sqb-cart', JSON.stringify(cart))
  }, [cart])

  useEffect(() => {
    localStorage.setItem('sqb-wishlist', JSON.stringify(wishlist))
  }, [wishlist])

  useEffect(() => {
    localStorage.setItem('sqb-guest-orders', JSON.stringify(guestOrders))
  }, [guestOrders])

  useEffect(() => {
    if (!accountToken) return undefined

    let active = true
    requestAccount({ method: 'GET', token: accountToken })
      .then(({ profile }) => {
        if (!active) return
        const normalizedProfile = normalizeProfile(profile)
        setAccountProfile(normalizedProfile)
        const form = profileToForm(normalizedProfile)
        setAccountForm(form)
        setSelectedShippingAddressId(form.defaultAddressId)
        updateShippingFromProfile(normalizedProfile, setShipping)
      })
      .catch((error) => {
        if (!active) return
        setAccountError(error.message)
        sessionStorage.removeItem('sqb-account-token')
        setAccountToken('')
      })
      .finally(() => {
        if (active) setAccountLoading(false)
      })

    return () => { active = false }
  }, [accountToken])

  useEffect(() => {
    if (!loginPopupOpen && !personalDetailsOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setLoginPopupOpen(false)
        setPersonalDetailsOpen(false)
        setAccountError('')
        setAccountCredentials((details) => ({ ...details, password: '' }))
        if (personalDetailsOpen) personalDetailsButtonRef.current?.focus()
        else accountButtonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [loginPopupOpen, personalDetailsOpen])

  useEffect(() => {
    const handlePopState = () => setRoute(initialRoute())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    const pageTitle = route.page === 'home'
      ? 'Style Queen Boutique'
      : route.page === 'product' && catalog
        ? `${catalog.products.find((product) => product.id === route.productId)?.name || 'Collections'} — Style Queen Boutique`
        : `${route.page[0].toUpperCase() + route.page.slice(1)} — Style Queen Boutique`
    document.title = pageTitle
  }, [route, catalog])

  const cartCount = cart.reduce((total, item) => total + item.qty, 0)
  const checkoutItems = checkoutCart || cart
  const orderHistory = accountProfile?.orderHistory || []
  const searchableOrders = accountProfile ? orderHistory : guestOrders
  const visibleOrders = accountProfile && !submittedOrderLookup
    ? orderHistory
    : searchableOrders.filter((entry) => matchesOrderContact(entry, submittedOrderLookup))
  const trackedOrder = visibleOrders.find((entry) => entry.id === route.orderId)
  const subtotal = useMemo(() => catalog ? checkoutItems.reduce((total, item) => {
    const product = catalog.products.find((entry) => entry.id === item.productId)
    return total + (product ? product.price * item.qty : 0)
  }, 0) : 0, [checkoutItems, catalog])
  const currentProduct = catalog?.products.find((product) => product.id === route.productId)
  const activeSize = currentProduct && !currentProduct.sizes.includes(selectedSize)
    ? currentProduct.sizes[0]
    : selectedSize
  const filterProducts = catalog?.products || []
  const availableCategories = (catalog?.collections || []).filter((collection) =>
    filterProducts.some((product) => product.category === collection.name))
  const availableGenders = [...new Set(filterProducts.map((product) => product.gender || 'Women'))]
  const availableColors = [...new Set(filterProducts.flatMap((product) => product.colors.map((color) => color.name)))]
  const availableMaterials = [...new Set(filterProducts.map((product) => product.material))]
  const availableSizes = [...new Set(filterProducts.flatMap((product) => product.sizes))]
  const ratedProductCount = filterProducts.filter((product) =>
    (Number(productRatingSummaries[product.id]) || 0) > 0).length
  const discountedProductCount = filterProducts.filter((product) =>
    (Number(product.discountPercentage) || 0) > 0).length
  const visibleProducts = useMemo(() => {
    if (!catalog) return []
    let products = [...catalog.products]
    if (collectionFilters.categories.length) {
      products = products.filter((product) => collectionFilters.categories.includes(product.category))
    }
    if (collectionFilters.genders.length) {
      products = products.filter((product) => collectionFilters.genders.includes(product.gender || 'Women'))
    }
    if (collectionFilters.colors.length) {
      products = products.filter((product) => product.colors.some((color) => collectionFilters.colors.includes(color.name)))
    }
    if (collectionFilters.materials.length) {
      products = products.filter((product) => collectionFilters.materials.includes(product.material))
    }
    if (collectionFilters.sizes.length) {
      products = products.filter((product) => product.sizes.some((size) => collectionFilters.sizes.includes(size)))
    }
    if (collectionFilters.minPrice !== '') {
      products = products.filter((product) => product.price >= Number(collectionFilters.minPrice))
    }
    if (collectionFilters.maxPrice !== '') {
      products = products.filter((product) => product.price <= Number(collectionFilters.maxPrice))
    }
    if (collectionFilters.minRating) {
      products = products.filter((product) =>
        (Number(productRatingSummaries[product.id]) || 0) >= collectionFilters.minRating)
    }
    if (collectionFilters.discountedOnly) {
      products = products.filter((product) => (Number(product.discountPercentage) || 0) > 0)
    }
    if (search.trim()) products = products.filter((product) => `${product.name} ${product.material} ${product.category}`.toLowerCase().includes(search.toLowerCase()))
    if (sort === 'Price: Low to High') products.sort((a, b) => a.price - b.price)
    if (sort === 'Price: High to Low') products.sort((a, b) => b.price - a.price)
    if (sort === 'Newest Arrivals') products.sort((a, b) => b.isNew - a.isNew)
    return products
  }, [catalog, collectionFilters, productRatingSummaries, sort, search])

  const toggleCollectionFilter = (key, value) => {
    setCollectionFilters((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((selected) => selected !== value)
        : [...current[key], value],
    }))
  }
  const clearCollectionFilters = () => {
    setCollectionFilters({
      categories: [],
      genders: [],
      colors: [],
      materials: [],
      sizes: [],
      minPrice: '',
      maxPrice: '',
      minRating: 0,
      discountedOnly: false,
    })
    setSearch('')
  }

  const navigate = (page, params = {}) => {
    const query = new URLSearchParams({ view: page, ...params })
    window.history.pushState({}, '', `?${query.toString()}`)
    setRoute({ page, productId: params.product || null, orderId: params.order || null })
    if (!['checkout', 'payment'].includes(page)) setCheckoutCart(null)
    if (page !== 'product') {
      setSelectedSize('S')
      setGalleryIndex(0)
      setGalleryZoom({ active: false, x: 50, y: 50 })
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openOrderTracking = (selectedOrder) => {
    if (!matchesOrderContact(selectedOrder, submittedOrderLookup)) {
      const contact = selectedOrder.email
        || selectedOrder.shippingAddress?.email
        || selectedOrder.phone
        || selectedOrder.shippingAddress?.phone
        || ''
      setOrderLookup(contact)
      setSubmittedOrderLookup(contact)
    }
    navigate('orders', { order: selectedOrder.id })
  }

  const openProduct = (id) => {
    const product = catalog?.products.find((entry) => entry.id === id)
    setSelectedSize(product?.sizes.includes('S') ? 'S' : product?.sizes[0] || 'S')
    setSelectedColor(0)
    setGalleryIndex(0)
    setGalleryZoom({ active: false, x: 50, y: 50 })
    navigate('product', { product: id })
  }

  const addToCart = (
    product,
    size = product.sizes.includes(selectedSize) ? selectedSize : product.sizes[0],
    colorIndex = product.colors[selectedColor] ? selectedColor : 0,
  ) => {
    setCart((items) => {
      const existing = items.find((item) => item.productId === product.id && item.size === size && item.colorIndex === colorIndex)
      return existing
        ? items.map((item) => item === existing ? { ...item, qty: item.qty + 1 } : item)
        : [...items, { productId: product.id, size, colorIndex, qty: 1 }]
    })
    setNotice(`${product.name} added to your bag`)
    window.setTimeout(() => setNotice(''), 2800)
  }

  const buyNow = (product, size, colorIndex) => {
    setCheckoutCart([{ productId: product.id, size, colorIndex, qty: 1 }])
    setShippingError('')
    setOrderError('')
    navigate('checkout')
  }

  const updateQuantity = (productId, size, colorIndex, delta) => {
    setCart((items) => items.map((item) => item.productId === productId && item.size === size && item.colorIndex === colorIndex
      ? { ...item, qty: item.qty + delta }
      : item).filter((item) => item.qty > 0))
  }

  const toggleWishlist = (product) => {
    const saved = wishlist.includes(product.id)
    setWishlist((items) => saved ? items.filter((id) => id !== product.id) : [...items, product.id])
    setNotice(saved ? 'Removed from your wishlist' : `${product.name} saved to your wishlist`)
    window.setTimeout(() => setNotice(''), 2800)
  }

  const updateShipping = (event) => {
    setSelectedShippingAddressId('')
    setShipping((details) => ({ ...details, [event.target.name]: event.target.value }))
  }

  const updateAccountCredentials = (event) => {
    setAccountError('')
    setAccountCredentials((details) => ({ ...details, [event.target.name]: event.target.value }))
  }
  const closeAccountPopup = () => {
    setLoginPopupOpen(false)
    setAccountError('')
    setAccountCredentials((details) => ({ ...details, password: '' }))
    accountButtonRef.current?.focus()
  }
  const openAdminSignIn = () => {
    setSignInType('admin')
    setAccountMode('login')
    setAccountError('')
    setAccountCredentials((details) => ({ ...details, password: '' }))
    setLoginPopupOpen(true)
  }
  const closePersonalDetails = () => {
    setPersonalDetailsOpen(false)
    personalDetailsButtonRef.current?.focus()
  }
  const updateAccountForm = (event) => {
    const { name, value, type, checked } = event.target
    setAccountNotice('')
    setAccountForm((details) => ({ ...details, [name]: type === 'checkbox' ? checked : value }))
  }

  const updateSavedAddress = (addressId, name, value) => {
    setAccountNotice('')
    setAccountForm((form) => ({
      ...form,
      addresses: form.addresses.map((address) => address.id === addressId
        ? { ...address, [name]: value }
        : address),
    }))
  }

  const addSavedAddress = () => {
    const id = `address-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setAccountNotice('')
    setAccountForm((form) => {
      const labels = form.addresses.map((address) => address.label)
      const label = !labels.includes('home') ? 'home' : !labels.includes('office') ? 'office' : 'other'
      return {
        ...form,
        addresses: [...form.addresses, {
          id,
          label,
          addressLine1: '',
          addressLine2: '',
          city: '',
          region: '',
          postalCode: '',
          country: '',
          isDefault: form.addresses.length === 0,
        }],
        defaultAddressId: form.defaultAddressId || id,
      }
    })
  }

  const removeSavedAddress = (addressId) => {
    setAccountNotice('')
    setAccountForm((form) => {
      const addresses = form.addresses.filter((address) => address.id !== addressId)
      const defaultAddressId = form.defaultAddressId === addressId ? addresses[0]?.id || '' : form.defaultAddressId
      return {
        ...form,
        addresses: addresses.map((address) => ({ ...address, isDefault: address.id === defaultAddressId })),
        defaultAddressId,
      }
    })
  }

  const setDefaultAddress = (addressId) => {
    setAccountNotice('')
    setAccountForm((form) => ({
      ...form,
      defaultAddressId: addressId,
      addresses: form.addresses.map((address) => ({ ...address, isDefault: address.id === addressId })),
    }))
  }

  const selectCheckoutAddress = (event) => {
    const addressId = event.target.value
    setSelectedShippingAddressId(addressId)
    if (accountProfile && addressId) {
      const address = accountProfile.addresses.find((entry) => entry.id === addressId)
      if (address) updateShippingFromProfile(accountProfile, setShipping, address)
    }
  }

  const submitAccountCredentials = async (event, closePopup = false) => {
    event.preventDefault()
    setAccountError('')
    setAccountNotice('')
    setAccountSaving(true)
    try {
      const result = await requestAccount({
        method: 'POST',
        body: JSON.stringify({ ...accountCredentials, action: accountMode === 'register' ? 'register' : 'login' }),
      })
      sessionStorage.setItem('sqb-account-token', result.token)
      setAccountToken(result.token)
      const profile = normalizeProfile(result.profile)
      setAccountProfile(profile)
      const form = profileToForm(profile)
      setAccountForm(form)
      setSelectedShippingAddressId(form.defaultAddressId)
      updateShippingFromProfile(profile, setShipping)
      setAccountCredentials((details) => ({ ...details, password: '' }))
      setAccountNotice(accountMode === 'register'
        ? 'Account created successfully. Add your Home or Office address below, then save your profile.'
        : 'Signed in successfully. Your saved profile and addresses are ready.')
      if (closePopup) {
        setLoginPopupOpen(false)
        setAccountMode('login')
        if (accountMode === 'register') navigate('account')
      }
    } catch (error) {
      setAccountError(`${accountMode === 'register' ? 'Could not create account' : 'Could not sign in'}: ${error.message}`)
    } finally {
      setAccountSaving(false)
    }
  }

  const submitAdminCredentials = async (event) => {
    event.preventDefault()
    setAccountError('')
    setAccountSaving(true)
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: accountCredentials.email, password: accountCredentials.password }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Admin sign-in failed.')
      sessionStorage.setItem('sqb-admin-token', result.token)
      setAdminToken(result.token)
      setAccountCredentials((details) => ({ ...details, password: '' }))
      setLoginPopupOpen(false)
      setSignInType('customer')
      navigate('admin')
    } catch (error) {
      setAccountError(`Could not sign in as admin: ${error.message}`)
    } finally {
      setAccountSaving(false)
    }
  }

  const saveAccountProfile = async (event) => {
    event.preventDefault()
    setAccountError('')
    setAccountNotice('')
    setAccountSaving(true)
    try {
      const { addresses, defaultAddressId, ...profileDetails } = accountForm
      const { profile: resultProfile } = await requestAccount({
        method: 'PUT',
        token: accountToken,
        body: JSON.stringify({
          ...profileDetails,
          addresses: addresses.map((address) => ({
            ...address,
            isDefault: address.id === defaultAddressId,
          })),
        }),
      })
      const profile = normalizeProfile(resultProfile)
      setAccountProfile(profile)
      const form = profileToForm(profile)
      setAccountForm(form)
      setSelectedShippingAddressId(form.defaultAddressId)
      updateShippingFromProfile(profile, setShipping)
      setAccountNotice(profile.addresses.length
        ? `Your profile and ${profile.addresses.length} saved ${profile.addresses.length === 1 ? 'address have' : 'addresses have'} been saved successfully.`
        : 'Profile saved successfully. Add a Home or Office address whenever you’re ready.')
    } catch (error) {
      setAccountError(`Could not save your profile and addresses: ${error.message}`)
    } finally {
      setAccountSaving(false)
    }
  }

  const signOut = async () => {
    setAccountError('')
    try {
      await requestAccount({ method: 'DELETE', token: accountToken })
    } catch (error) {
      setAccountError(error.message)
    } finally {
      sessionStorage.removeItem('sqb-account-token')
      setAccountToken('')
      setAccountProfile(null)
      setAccountForm(emptyProfileForm)
      setSelectedShippingAddressId('')
      setAccountNotice('')
      setAccountMode('login')
    }
  }

  const saveShippingAndContinue = async (event) => {
    event.preventDefault()
    setShippingError('')
    setShippingSaving(true)

    try {
      const response = await fetch('/api/shipping-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...shipping, delivery }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The server rejected the shipping details.')
      navigate('payment')
    } catch (error) {
      setShippingError(`Could not save your shipping details: ${error.message}`)
    } finally {
      setShippingSaving(false)
    }
  }

  const placeOrder = async (event) => {
    event.preventDefault()
    setOrderError('')
    setPlacingOrder(true)
    const items = checkoutItems.map((item) => {
      const product = catalog.products.find((entry) => entry.id === item.productId)
      if (!product) return null
      const color = product.colors[item.colorIndex] || product.colors[0]
      return {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        image: product.images[0],
        size: item.size,
        colorIndex: item.colorIndex,
        colorName: color.name,
        unitPrice: product.price,
        quantity: item.qty,
      }
    }).filter(Boolean)
    const orderDetails = {
      items,
      shippingAddress: {
        firstName: shipping.firstName,
        lastName: shipping.lastName,
        email: shipping.email,
        phone: shipping.phone,
        street: shipping.street,
        city: shipping.city,
        state: shipping.state,
        postal: shipping.postal,
        country: shipping.country,
      },
      deliveryMethod: delivery,
      paymentMethod,
    }

    try {
      let placedOrder
      if (accountToken) {
        const result = await requestAccount({
          method: 'POST',
          token: accountToken,
          body: JSON.stringify({ action: 'place-order', ...orderDetails }),
        })
        placedOrder = result.order
        setAccountProfile(normalizeProfile(result.profile))
      } else {
        const createdAt = new Date().toISOString()
        placedOrder = {
          id: `guest-${Date.now()}`,
          number: `SQ-${Math.floor(10000 + Math.random() * 90000)}`,
          createdAt,
          status: 'confirmed',
          statusTimeline: [{ status: 'confirmed', label: 'Order confirmed', timestamp: createdAt }],
          tracking: { carrier: null, trackingNumber: null, trackingUrl: null },
          ...orderDetails,
          subtotal,
          total: subtotal,
        }
      }

      const newOrder = {
        ...placedOrder,
        name: `${shipping.firstName} ${shipping.lastName}`.trim(),
        email: shipping.email,
        city: shipping.city,
        state: shipping.state,
        postal: shipping.postal,
        country: shipping.country,
        street: shipping.street,
        delivery,
      }
      if (!accountToken) {
        const guestOrder = {
          id: newOrder.id,
          number: newOrder.number,
          createdAt: newOrder.createdAt,
          status: newOrder.status,
          statusTimeline: newOrder.statusTimeline,
          tracking: newOrder.tracking,
          items: newOrder.items,
          subtotal: newOrder.subtotal,
          total: newOrder.total,
          email: newOrder.email,
          phone: newOrder.shippingAddress.phone,
        }
        setGuestOrders((orders) => [guestOrder, ...orders])
      }
      sessionStorage.setItem('sqb-order', JSON.stringify(newOrder))
      setOrder(newOrder)
      if (checkoutCart) setCheckoutCart(null)
      else setCart([])
      navigate('confirmation')
    } catch (error) {
      setOrderError(`Could not place your order: ${error.message}`)
    } finally {
      setPlacingOrder(false)
    }
  }

  if (loadError) return <main className="load-state"><h1>We couldn’t open the collection.</h1><p>{loadError}. Please refresh and try again.</p></main>
  if (!catalog) return <main className="load-state"><span className="loader" /><p>Opening the atelier…</p></main>

  return (
    <div className="app-shell">
      <Header
        count={cartCount}
        onNavigate={navigate}
        onBag={() => navigate('bag')}
        onSignOut={signOut}
        onAccount={() => {
          if (accountProfile || accountLoading) {
            navigate('account')
          } else {
            setSignInType('customer')
            setAccountMode('login')
            setAccountError('')
            setLoginPopupOpen(true)
          }
        }}
        accountProfile={accountProfile}
        accountButtonRef={accountButtonRef}
        search={searchOpen}
        setSearch={setSearch}
        onSearch={() => { setSearchOpen((open) => !open); if (searchOpen) setSearch('') }}
      />

      {loginPopupOpen && (
        <AccountLoginModal
          onClose={closeAccountPopup}
          signInType={signInType}
          setSignInType={setSignInType}
          accountMode={accountMode}
          setAccountMode={setAccountMode}
          credentials={accountCredentials}
          onCredentialsChange={updateAccountCredentials}
          onClearError={() => setAccountError('')}
          error={accountError}
          saving={accountSaving}
          onSubmit={(event) => submitAccountCredentials(event, true)}
          onAdminSubmit={submitAdminCredentials}
          autoFocus
        />
      )}

      {route.page === 'home' && (
        <main>
          <section className="home-hero">
            <div className="hero-copy">
              <span className="eyebrow">Autumn / Winter Atelier · 2026</span>
              <h1>Tailored grace<br /><em>for every occasion.</em></h1>
              <p>Discover hand-draped designer wear, heirloom bridal silhouettes, and bespoke pieces crafted inside our private atelier.</p>
              <div className="hero-actions"><button className="button button-primary" onClick={() => navigate('collections')}>Explore the collection <Icon>arrow_forward</Icon></button><a href="#atelier" className="underlined-link">Discover our atelier <Icon>east</Icon></a></div>
              <div className="hero-caption"><span className="caption-rule" /> Considered pieces, made to be kept.</div>
            </div>
            <div className="hero-image-wrap"><img src={catalog.heroImage} alt="A flowing garnet gown in a sunlit atelier" /><div className="hero-image-note">THE AUTUMN EDITION <span>New York · Est. 2012</span></div></div>
          </section>

          <section className="section featured-section">
            <div className="section-heading"><div><p className="eyebrow">A study in elegance</p><h2>Signature pieces</h2></div><button className="underlined-link" onClick={() => navigate('collections')}>View all collections <Icon>arrow_forward</Icon></button></div>
            <div className="product-grid featured-grid">
              {catalog.products.slice(0, 3).map((product) => <ProductCard key={product.id} product={product} onOpen={openProduct} onAdd={addToCart} />)}
            </div>
          </section>

          <section className="atelier-banner" id="atelier">
            <div className="atelier-image"><img src={catalog.atelierImage} alt="Atelier worktable with tailoring tools and silk" /></div>
            <div className="atelier-copy"><p className="eyebrow">The art of the atelier</p><h2>Made for you.<br /><em>Made to last.</em></h2><p>From the first sketch to the final hand-finished seam, every piece carries the quiet care of our atelier. Discover thoughtful tailoring and a more personal kind of luxury.</p><button className="button button-outline" onClick={() => navigate('collections')}>Discover our pieces <Icon>arrow_forward</Icon></button></div>
          </section>

          <section className="service-strip">
            {catalog.services.map((service) => <article key={service.title}><Icon>{service.icon}</Icon><h3>{service.title}</h3><p>{service.description}</p></article>)}
          </section>
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'collections' && (
        <main className="page-main">
          <div className="breadcrumbs"><button onClick={() => navigate('home')}>Home</button><Icon>chevron_right</Icon><span>Fashion Collections</span></div>
          <div className="collection-layout">
            <aside className="collection-filter-panel" aria-label="Product filters">
              <div className="collection-filter-heading">
                <div><h2>Filters</h2><p>{filterProducts.length} Products</p></div>
                <button type="button" className="collection-filter-clear" onClick={clearCollectionFilters}>Clear all</button>
              </div>
              <CollectionFilterSection title="Category">
                {availableCategories.map((collection) => (
                  <CollectionFilterOption
                    key={collection.id}
                    label={collection.name}
                    checked={collectionFilters.categories.includes(collection.name)}
                    onChange={() => toggleCollectionFilter('categories', collection.name)}
                    count={filterProducts.filter((product) => product.category === collection.name).length}
                  />
                ))}
              </CollectionFilterSection>
              <CollectionFilterSection title="Gender">
                {availableGenders.map((gender) => (
                  <CollectionFilterOption
                    key={gender}
                    label={gender}
                    checked={collectionFilters.genders.includes(gender)}
                    onChange={() => toggleCollectionFilter('genders', gender)}
                    count={filterProducts.filter((product) => (product.gender || 'Women') === gender).length}
                  />
                ))}
              </CollectionFilterSection>
              <CollectionFilterSection title="Color">
                {availableColors.map((color) => (
                  <CollectionFilterOption
                    key={color}
                    label={color}
                    checked={collectionFilters.colors.includes(color)}
                    onChange={() => toggleCollectionFilter('colors', color)}
                    count={filterProducts.filter((product) => product.colors.some((entry) => entry.name === color)).length}
                  />
                ))}
              </CollectionFilterSection>
              <CollectionFilterSection title="Fabric">
                {availableMaterials.map((material) => (
                  <CollectionFilterOption
                    key={material}
                    label={material}
                    checked={collectionFilters.materials.includes(material)}
                    onChange={() => toggleCollectionFilter('materials', material)}
                    count={filterProducts.filter((product) => product.material === material).length}
                  />
                ))}
              </CollectionFilterSection>
              <CollectionFilterSection title="Size">
                {availableSizes.map((size) => (
                  <CollectionFilterOption
                    key={size}
                    label={size}
                    checked={collectionFilters.sizes.includes(size)}
                    onChange={() => toggleCollectionFilter('sizes', size)}
                    count={filterProducts.filter((product) => product.sizes.includes(size)).length}
                  />
                ))}
              </CollectionFilterSection>
              <CollectionFilterSection title="Price">
                <div className="collection-price-fields">
                  <label>Min price<input type="number" min="0" value={collectionFilters.minPrice} onChange={(event) => setCollectionFilters((current) => ({ ...current, minPrice: event.target.value }))} /></label>
                  <span>to</span>
                  <label>Max price<input type="number" min="0" value={collectionFilters.maxPrice} onChange={(event) => setCollectionFilters((current) => ({ ...current, maxPrice: event.target.value }))} /></label>
                </div>
              </CollectionFilterSection>
              <CollectionFilterSection title="Rating">
                {[5, 4, 3, 2, 1].map((rating) => (
                  <CollectionFilterOption
                    key={rating}
                    type="radio"
                    name="collection-rating"
                    label={`${rating} stars & up`}
                    checked={collectionFilters.minRating === rating}
                    onChange={() => setCollectionFilters((current) => ({ ...current, minRating: rating }))}
                    count={filterProducts.filter((product) => (Number(productRatingSummaries[product.id]) || 0) >= rating).length}
                  />
                ))}
                {!ratedProductCount && <p className="collection-filter-note">No products have ratings yet.</p>}
                {ratingFilterError && <p className="collection-filter-error" role="status">Ratings could not be loaded: {ratingFilterError}</p>}
              </CollectionFilterSection>
              <CollectionFilterSection title="Discount">
                <CollectionFilterOption
                  label="Discounted products"
                  checked={collectionFilters.discountedOnly}
                  onChange={(event) => setCollectionFilters((current) => ({ ...current, discountedOnly: event.target.checked }))}
                  count={discountedProductCount}
                />
                {!discountedProductCount && <p className="collection-filter-note">No products currently have a discount.</p>}
              </CollectionFilterSection>
            </aside>
            <section className="collection-results" aria-label="Collection products">
              <div className="collection-toolbar">
                <span className="collection-results-count">Showing {visibleProducts.length} of {filterProducts.length} products</span>
                <label className="sort-control">Sort by <select value={sort} onChange={(event) => setSort(event.target.value)}><option>Featured</option><option>Price: Low to High</option><option>Price: High to Low</option><option>Newest Arrivals</option></select></label>
              </div>
              {visibleProducts.length ? <div className="product-grid collection-grid">{visibleProducts.map((product) => <ProductCard key={product.id} product={product} onOpen={openProduct} onAdd={addToCart} />)}</div> : <div className="empty-search"><Icon>search_off</Icon><h2>No pieces found</h2><p>Try changing or clearing the filters.</p><button className="button button-outline" onClick={clearCollectionFilters}>Clear filters</button></div>}
            </section>
          </div>
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'product' && currentProduct && (
        <main className="page-main product-page">
          <div className="breadcrumbs"><button onClick={() => navigate('home')}>Home</button><Icon>chevron_right</Icon><button onClick={() => navigate('collections')}>Fashion Collections</button><Icon>chevron_right</Icon><span>{currentProduct.name}</span></div>
          <div className="product-detail-layout">
            <div className="product-gallery">
              <div className="gallery-thumbnails">{currentProduct.images.map((image, index) => <button key={image} className={galleryIndex === index ? 'thumbnail selected' : 'thumbnail'} onClick={() => { setGalleryIndex(index); setGalleryZoom((current) => ({ ...current, active: false })) }} aria-label={`View image ${index + 1}`}><img src={image} alt="" /></button>)}</div>
              <div
                className={galleryZoom.active ? 'gallery-main zoomed' : 'gallery-main'}
                onMouseEnter={() => setGalleryZoom((current) => ({ ...current, active: true }))}
                onMouseLeave={() => setGalleryZoom((current) => ({ ...current, active: false }))}
                onMouseMove={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect()
                  const x = Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100))
                  const y = Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100))
                  setGalleryZoom({ active: true, x, y })
                }}
              >
                <img
                  src={currentProduct.images[galleryIndex]}
                  alt={currentProduct.name}
                  style={{ transformOrigin: `${galleryZoom.x}% ${galleryZoom.y}%` }}
                />
              </div>
            </div>
            <section className="product-info">
              <div className="product-info-heading"><p className="eyebrow">{currentProduct.category}<span>{currentProduct.sku}</span></p><h1>{currentProduct.name}</h1><p className="detail-price">{money(currentProduct.price)}</p></div>
              <p className="product-description">{currentProduct.description}</p>
              <div className="option-group"><div className="option-heading"><span>Color: <b>{currentProduct.colors[selectedColor].name}</b></span></div><div className="color-options">{currentProduct.colors.map((color, index) => <button key={color.name} style={{ '--swatch': color.hex }} className={selectedColor === index ? 'color-swatch selected' : 'color-swatch'} onClick={() => setSelectedColor(index)} aria-label={color.name} aria-pressed={selectedColor === index} />)}</div></div>
              <div className="option-group"><div className="option-heading"><span>Select size</span><details className="size-guide"><summary><Icon>straighten</Icon> Size guide</summary><div className="size-popover"><strong>Find your fit</strong><p>Our pieces are designed for a relaxed, true-to-size fit. Between sizes? We recommend sizing up.</p><span>XS  ·  S  ·  M  ·  L  ·  XL</span></div></details></div><div className="size-options">{currentProduct.sizes.map((size) => <button key={size} className={activeSize === size ? 'size-option selected' : 'size-option'} onClick={() => setSelectedSize(size)} aria-pressed={activeSize === size}><span>{size}</span><small>{money(currentProduct.price)}</small></button>)}</div></div>
              <div className="purchase-actions"><button className="button button-primary add-to-bag" onClick={() => addToCart(currentProduct, activeSize)}><Icon>shopping_bag</Icon> Add to bag</button><button className="button button-outline buy-now-button" onClick={() => buyNow(currentProduct, activeSize, selectedColor)}><Icon>bolt</Icon> Buy now</button><button className="icon-button wishlist-button" aria-label={wishlist.includes(currentProduct.id) ? 'Remove from wishlist' : 'Save to wishlist'} aria-pressed={wishlist.includes(currentProduct.id)} onClick={() => toggleWishlist(currentProduct)}><Icon className={wishlist.includes(currentProduct.id) ? 'filled-icon' : ''}>favorite</Icon></button></div>
              <button className="custom-stitching" onClick={() => setNotice('Our atelier team will be delighted to help. Write to hello@stylequeenatelier.com')}><Icon>content_cut</Icon> Request custom stitching</button>
              <div className="specifications">{currentProduct.specifications.map((spec) => <div key={spec.label}><span>{spec.label}</span><b>{spec.value}</b></div>)}</div>
            </section>
          </div>
          <ProductDetails
            key={currentProduct.id}
            product={currentProduct}
            accountToken={accountToken}
            accountProfile={accountProfile}
            onNavigate={navigate}
          />
          <section className="section related-section"><div className="section-heading"><div><p className="eyebrow">From the atelier</p><h2>You may also love</h2></div></div><div className="product-grid featured-grid">{catalog.products.filter((product) => product.id !== currentProduct.id).slice(0, 3).map((product) => <ProductCard key={product.id} product={product} onOpen={openProduct} onAdd={addToCart} />)}</div></section>
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'admin' && <AdminPage
        catalog={catalog}
        token={adminToken}
        setToken={setAdminToken}
        onAdminSignIn={openAdminSignIn}
        onProductAdded={(product) => setCatalog((current) => ({ ...current, products: [...current.products, product] }))}
      />}

      {route.page === 'bag' && (
        <main className="page-main">
          <div className="breadcrumbs"><button onClick={() => navigate('home')}>Home</button><Icon>chevron_right</Icon><span>Shopping bag</span></div>
          <section className="page-title-row"><div><p className="eyebrow">Your selections</p><h1>Your shopping bag</h1></div><span>{cartCount} {cartCount === 1 ? 'garment' : 'garments'}</span></section>
          {cart.length ? <div className="bag-layout"><div className="bag-items">
            {cart.map((item) => {
              const product = catalog.products.find((entry) => entry.id === item.productId)
              if (!product) return null
              return <article className="bag-item" key={`${item.productId}-${item.size}-${item.colorIndex}`}><button className="bag-image" onClick={() => openProduct(product.id)}><img src={product.images[0]} alt={product.name} /></button><div className="bag-item-detail"><div className="bag-item-title"><div><span className="sku">{product.sku}</span><h2>{product.name}</h2><p>{product.colors[item.colorIndex]?.name || product.colors[0].name} · Size {item.size} · {product.material}</p></div><b>{money(product.price * item.qty)}</b></div><div className="bag-item-controls"><div className="quantity-control"><button aria-label="Decrease quantity" onClick={() => updateQuantity(item.productId, item.size, item.colorIndex, -1)}><Icon>remove</Icon></button><span>{item.qty}</span><button aria-label="Increase quantity" onClick={() => updateQuantity(item.productId, item.size, item.colorIndex, 1)}><Icon>add</Icon></button></div><button className="remove-button" onClick={() => updateQuantity(item.productId, item.size, item.colorIndex, -item.qty)}><Icon>delete</Icon> Remove</button></div></div></article>
            })}
            <label className="atelier-note">A note for our atelier<textarea rows="3" placeholder="Gift message or fitting request..." /></label>
          </div><OrderSummary cart={cart} catalog={catalog} onCheckout={() => navigate('checkout')} /></div> : <div className="empty-bag"><Icon>shopping_bag</Icon><h2>Your bag is taking a little breather.</h2><p>Find something beautiful in our latest collection.</p><button className="button button-primary" onClick={() => navigate('collections')}>Explore collections <Icon>arrow_forward</Icon></button></div>}
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'account' && (
        <main className="page-main account-page">
          <div className="breadcrumbs"><button onClick={() => navigate('home')}>Home</button><Icon>chevron_right</Icon><span>My account</span></div>
          <section className="account-heading"><p className="eyebrow">Your atelier account</p><h1>{accountProfile ? `Welcome, ${accountProfile.firstName}.` : 'My account'}</h1><p>Keep your details close for a more personal shopping experience.</p></section>
          {accountLoading ? <div className="account-loading"><span className="loader" /><p>Opening your account…</p></div> : accountProfile ? (
            <>
            <section className="account-content">
              <div className="account-section-heading"><div><p className="eyebrow">Customer profile</p><h2>Account details</h2></div><button className="text-button" type="button" onClick={signOut}>Sign out</button></div>
              <p className="account-email"><Icon>mail</Icon>{accountProfile.email}</p>
              <button className="button button-outline" type="button" ref={personalDetailsButtonRef} onClick={() => setPersonalDetailsOpen(true)}><Icon>edit</Icon> Personal details</button>
            </section>
            {personalDetailsOpen && (
              <div className="account-modal-backdrop" onMouseDown={(event) => {
                if (event.target === event.currentTarget) closePersonalDetails()
              }}>
                <section className="account-modal account-profile-modal" role="dialog" aria-modal="true" aria-labelledby="personal-details-title">
                  <div className="account-modal-heading">
                    <div><p className="eyebrow">Customer profile</p><h2 id="personal-details-title">Personal details</h2></div>
                    <button className="icon-button account-modal-close" type="button" onClick={closePersonalDetails} aria-label="Close personal details"><Icon>close</Icon></button>
                  </div>
                  <section className="account-content account-modal-profile">
                    <p className="account-email"><Icon>mail</Icon>{accountProfile.email}</p>
                    <form className="account-form" onSubmit={saveAccountProfile}>
                      <fieldset><legend>Contact details</legend><div className="account-form-grid">
                        <label>First name<input name="firstName" value={accountForm.firstName} onChange={updateAccountForm} required maxLength="80" autoComplete="given-name" autoFocus /></label>
                        <label>Last name<input name="lastName" value={accountForm.lastName} onChange={updateAccountForm} required maxLength="80" autoComplete="family-name" /></label>
                        <label>Phone number<input name="phone" type="tel" value={accountForm.phone} onChange={updateAccountForm} maxLength="40" autoComplete="tel" /></label>
                        <label>Date of birth<input name="dateOfBirth" type="date" value={accountForm.dateOfBirth} onChange={updateAccountForm} /></label>
                        <label className="wide-field">Style preferences<select name="gender" value={accountForm.gender} onChange={updateAccountForm}><option value="">Prefer not to specify</option><option value="female">Womenswear</option><option value="male">Menswear</option><option value="nonbinary">Non-binary</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
                      </div></fieldset>
                      <fieldset className="saved-addresses-fieldset">
                        <legend>Saved addresses</legend>
                        <p className="address-help">Add up to 10 addresses and choose which one should be used by default.</p>
                        {accountForm.addresses.map((address, index) => (
                          <section className="saved-address-card" key={address.id}>
                            <div className="saved-address-heading">
                              <label className="default-address-choice">
                                <input type="radio" name="defaultAddress" checked={accountForm.defaultAddressId === address.id} onChange={() => setDefaultAddress(address.id)} />
                                <span>{address.label[0].toUpperCase() + address.label.slice(1)}{accountForm.defaultAddressId === address.id && <small>Default</small>}</span>
                              </label>
                              <button className="remove-address-button" type="button" onClick={() => removeSavedAddress(address.id)}>Remove</button>
                            </div>
                            <div className="account-form-grid">
                              <label>Address label<select value={address.label} onChange={(event) => updateSavedAddress(address.id, 'label', event.target.value)}><option value="home">Home</option><option value="office">Office</option><option value="other">Other</option></select></label>
                              <label className="wide-field">Address line 1<input value={address.addressLine1} onChange={(event) => updateSavedAddress(address.id, 'addressLine1', event.target.value)} required maxLength="200" autoComplete={index === 0 ? 'address-line1' : 'off'} /></label>
                              <label className="wide-field">Address line 2 <span className="field-hint">Apartment, suite, unit (optional)</span><input value={address.addressLine2} onChange={(event) => updateSavedAddress(address.id, 'addressLine2', event.target.value)} maxLength="200" autoComplete={index === 0 ? 'address-line2' : 'off'} /></label>
                              <label>City<input value={address.city} onChange={(event) => updateSavedAddress(address.id, 'city', event.target.value)} required maxLength="100" autoComplete={index === 0 ? 'address-level2' : 'off'} /></label>
                              <label>State / region<input value={address.region} onChange={(event) => updateSavedAddress(address.id, 'region', event.target.value)} required maxLength="100" autoComplete={index === 0 ? 'address-level1' : 'off'} /></label>
                              <label>Postal code<input value={address.postalCode} onChange={(event) => updateSavedAddress(address.id, 'postalCode', event.target.value)} required maxLength="30" autoComplete={index === 0 ? 'postal-code' : 'off'} /></label>
                              <label>Country<input value={address.country} onChange={(event) => updateSavedAddress(address.id, 'country', event.target.value)} required maxLength="100" autoComplete={index === 0 ? 'country-name' : 'off'} /></label>
                            </div>
                          </section>
                        ))}
                        <button className="button button-outline add-address-button" type="button" onClick={addSavedAddress} disabled={accountForm.addresses.length >= 10}><Icon>add</Icon> Add an address</button>
                      </fieldset>
                      <label className="account-checkbox"><input type="checkbox" name="marketingEmails" checked={accountForm.marketingEmails} onChange={updateAccountForm} /> Send me occasional Style Queen atelier updates</label>
                      {accountError && <p className="account-error" role="alert" aria-live="assertive">{accountError}</p>}
                      {accountNotice && <p className="account-success" role="status" aria-live="polite">{accountNotice}</p>}
                      <button className="button button-primary" type="submit" disabled={accountSaving}>{accountSaving ? 'Saving profile and addresses…' : 'Save profile'} {!accountSaving && <Icon>arrow_forward</Icon>}</button>
                    </form>
                  </section>
                </section>
              </div>
            )}
            <section className="account-order-history">
              <div className="account-section-heading"><div><p className="eyebrow">Your purchases</p><h2>Order history</h2></div><span className="order-count">{orderHistory.length} {orderHistory.length === 1 ? 'order' : 'orders'}</span></div>
              {orderHistory.length ? (
                <>
                  <div className="order-history-list">{orderHistory.slice(0, 3).map((entry) => <OrderCard key={entry.id} order={entry} catalog={catalog} onTrack={() => openOrderTracking(entry)} />)}</div>
                  <button className="text-button view-orders-button" type="button" onClick={() => navigate('orders')}>View all orders <Icon>arrow_forward</Icon></button>
                </>
              ) : <p className="order-history-empty">Your placed orders will appear here. Sign in before checkout to save orders to your account.</p>}
            </section>
           </>
          ) : (
            <section className="account-content account-auth">
             <AccountAccessForm
               signInType={signInType}
               setSignInType={setSignInType}
               accountMode={accountMode}
               setAccountMode={setAccountMode}
               credentials={accountCredentials}
               onCredentialsChange={updateAccountCredentials}
               onClearError={() => setAccountError('')}
               error={accountError}
               saving={accountSaving}
               onSubmit={submitAccountCredentials}
               onAdminSubmit={submitAdminCredentials}
             />
            </section>
          )}
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'orders' && (
        <main className="page-main orders-page">
          <div className="breadcrumbs"><button onClick={() => navigate('home')}>Home</button><Icon>chevron_right</Icon>{accountProfile ? <button onClick={() => navigate('account')}>My account</button> : <span>Track order</span>}<Icon>chevron_right</Icon><span>{accountProfile ? 'Order history' : 'Track order'}</span></div>
          <section className="account-heading"><p className="eyebrow">{accountProfile ? 'Your purchases' : 'Guest order tracking'}</p><h1>{accountProfile ? 'Order history' : 'Track your order'}</h1><p>{accountProfile ? 'Review previous purchases and follow each order’s atelier progress.' : 'Follow the progress of orders placed without signing in on this device.'}</p></section>
          {!accountLoading && <form className="order-lookup-form" onSubmit={(event) => {
            event.preventDefault()
            setSubmittedOrderLookup(orderLookup.trim())
          }}>
            <label htmlFor="order-contact-lookup">Email or phone number</label>
            <input id="order-contact-lookup" type="text" value={orderLookup} onChange={(event) => {
              setOrderLookup(event.target.value)
              setSubmittedOrderLookup('')
            }} required minLength="5" maxLength="254" autoComplete="off" placeholder="Enter the contact used at checkout" />
            <button className="button button-primary" type="submit">Find order <Icon>search</Icon></button>
          </form>}
          {accountLoading ? <div className="account-loading"><span className="loader" /><p>Loading your orders…</p></div> : accountProfile && !orderHistory.length ? (
            <section className="orders-empty"><Icon>shopping_bag</Icon><h2>No orders yet</h2><p>Your first order will appear here after you complete checkout while signed in.</p><button className="button button-primary" type="button" onClick={() => navigate('collections')}>Explore collections <Icon>arrow_forward</Icon></button></section>
          ) : visibleOrders.length ? (
            <div className="orders-page-content">
              {trackedOrder && <OrderTracking order={trackedOrder} onBack={() => navigate('orders')} />}
              <section className="all-orders-section">
                <h2>{accountProfile ? submittedOrderLookup ? 'Matching orders' : 'All orders' : 'Matching guest orders'} <span>{visibleOrders.length}</span></h2>
                <div className="order-history-list">{visibleOrders.map((entry) => <OrderCard key={entry.id} order={entry} catalog={catalog} onTrack={() => openOrderTracking(entry)} />)}</div>
              </section>
            </div>
          ) : submittedOrderLookup ? (
            <section className="orders-empty"><Icon>search_off</Icon><h2>No matching orders</h2><p>Check the email or phone number used at checkout and try again.</p></section>
          ) : accountProfile ? null : (
            <section className="orders-empty"><Icon>local_shipping</Icon><h2>Find your order</h2><p>Enter the email or phone number used at checkout. Guest orders can only be found on the device where they were placed.</p></section>
          )}
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'checkout' && (
        <main className="page-main checkout-page">
          <div className="checkout-top"><button className="back-link" onClick={() => navigate('bag')}><Icon>arrow_back</Icon> Back to bag</button><div className="checkout-steps"><span className="current">01 <i>Shipping</i></span><span>02 <i>Payment</i></span><span>03 <i>Confirmation</i></span></div></div>
          <div className="checkout-layout"><form className="checkout-form" onSubmit={saveShippingAndContinue}>
            <p className="eyebrow">Step 1 of 3</p><h1>Shipping &amp; delivery</h1>
            <fieldset><legend>Contact details</legend><div className="form-grid"><label>Email address<input name="email" type="email" value={shipping.email} onChange={updateShipping} required placeholder="you@example.com" /></label><label>Phone number<input name="phone" type="tel" value={shipping.phone} onChange={updateShipping} required placeholder="+1 (555) 000-0000" /></label></div></fieldset>
            <fieldset><legend>Delivery address</legend>
              {accountProfile?.addresses.length > 0 && <label className="saved-address-picker">Use a saved address<select value={selectedShippingAddressId} onChange={selectCheckoutAddress}><option value="">Enter a different address</option>{accountProfile.addresses.map((address) => <option key={address.id} value={address.id}>{address.label[0].toUpperCase() + address.label.slice(1)} · {address.addressLine1}, {address.city}</option>)}</select></label>}
              <div className="form-grid"><label>First name<input name="firstName" value={shipping.firstName} onChange={updateShipping} required /></label><label>Last name<input name="lastName" value={shipping.lastName} onChange={updateShipping} required /></label><label className="wide-field">Street address<input name="street" value={shipping.street} onChange={updateShipping} required /></label><label>City<input name="city" value={shipping.city} onChange={updateShipping} required /></label><label>State / region<input name="state" value={shipping.state} onChange={updateShipping} required /></label><label>Postal code<input name="postal" value={shipping.postal} onChange={updateShipping} required /></label><label>Country<input name="country" value={shipping.country} onChange={updateShipping} required /></label></div></fieldset>
            <fieldset><legend>Delivery method</legend><div className="delivery-options"><label className={delivery === 'courier' ? 'delivery-option chosen' : 'delivery-option'}><input type="radio" name="delivery" checked={delivery === 'courier'} onChange={() => setDelivery('courier')} /><span><b>Insured express courier</b><small>2–3 business days in our signature garment box</small></span><strong>Free</strong></label><label className={delivery === 'pickup' ? 'delivery-option chosen' : 'delivery-option'}><input type="radio" name="delivery" checked={delivery === 'pickup'} onChange={() => setDelivery('pickup')} /><span><b>Atelier fitting &amp; pickup</b><small>Ready tomorrow at 418 Mercer Promenade</small></span><strong>Free</strong></label></div></fieldset>
            {shippingError && <p className="shipping-save-error" role="alert">{shippingError}</p>}
            <button className="button button-primary" type="submit" disabled={shippingSaving}>{shippingSaving ? 'Saving shipping details…' : 'Continue to payment'} {!shippingSaving && <Icon>arrow_forward</Icon>}</button>
            <p className="shipping-save-note">Your shipping details are saved to a local JSON file when you continue. This prototype is intended for local use only.</p>
          </form><OrderSummary cart={checkoutItems} catalog={catalog} compact /></div>
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'payment' && (
        <main className="page-main checkout-page">
          <div className="checkout-top"><button className="back-link" onClick={() => navigate('checkout')}><Icon>arrow_back</Icon> Back to shipping</button><div className="checkout-steps"><span className="complete">01 <i>Shipping</i></span><span className="current">02 <i>Payment</i></span><span>03 <i>Confirmation</i></span></div></div>
          <form className="checkout-layout" onSubmit={placeOrder}><section className="checkout-form">
            <p className="eyebrow">Step 2 of 3</p><h1>Payment details</h1><fieldset><legend>Select payment method</legend><div className="payment-options">{[['card', 'credit_card', 'Card'], ['wallet', 'account_balance_wallet', 'Express pay'], ['bank', 'account_balance', 'Bank transfer']].map(([value, icon, label]) => <button key={value} type="button" className={paymentMethod === value ? 'payment-option chosen' : 'payment-option'} onClick={() => setPaymentMethod(value)}><Icon>{icon}</Icon>{label}</button>)}</div></fieldset>
            {paymentMethod === 'card' ? <fieldset className="card-fieldset"><p className="demo-payment-note">Demo checkout only — no payment is processed. Do not enter real card details.</p><label>Name on card<input required autoComplete="cc-name" placeholder="Name as it appears on card" /></label><label>Card number<input required inputMode="numeric" autoComplete="cc-number" minLength="12" maxLength="19" placeholder="••••  ••••  ••••  ••••" /></label><div className="form-grid"><label>Expiration date<input required autoComplete="cc-exp" placeholder="MM / YY" /></label><label>Security code<input required inputMode="numeric" autoComplete="cc-csc" minLength="3" maxLength="4" placeholder="CVC" /></label></div><label className="checkbox-label"><input type="checkbox" defaultChecked /> Billing address matches shipping address</label></fieldset> : <div className="payment-message"><Icon>{paymentMethod === 'wallet' ? 'account_balance_wallet' : 'account_balance'}</Icon><p>{paymentMethod === 'wallet' ? 'You’ll securely confirm your express payment after placing your order.' : 'Bank transfer instructions will be included in your order confirmation.'}</p></div>}
            {!accountProfile && <p className="order-history-checkout-note">Want this purchase in your order history? <button type="button" onClick={() => navigate('account')}>Sign in before placing your order.</button></p>}
            {orderError && <p className="order-save-error" role="alert">{orderError}</p>}
            <button className="button button-primary payment-submit" type="submit" disabled={!checkoutItems.length || placingOrder}>{placingOrder ? 'Placing order…' : <><Icon>lock</Icon> Place order · {money(subtotal)}</>}</button><p className="secure-note"><Icon>verified_user</Icon> Demo checkout · payment details are never saved</p>
          </section><OrderSummary cart={checkoutItems} catalog={catalog} compact /></form>
          <Footer onNavigate={navigate} />
        </main>
      )}

      {route.page === 'confirmation' && (
        <main className="page-main confirmation-page">
          <section className="confirmation-card"><div className="success-mark"><Icon>check</Icon></div><p className="eyebrow">Order {order?.number || 'SQ-84921'}</p><h1>Thank you{order?.name ? `, ${order.name.split(' ')[0]}` : ''}.</h1><p>Your order is confirmed. Our atelier team is preparing your garments for dispatch{order?.email ? `, and a receipt is on its way to ${order.email}` : ''}.</p><div className="confirmation-actions">{order?.id && <button className="button button-outline" onClick={() => openOrderTracking(order)}>Track this order <Icon>arrow_forward</Icon></button>}<button className="button button-primary" onClick={() => navigate('collections')}>Continue shopping <Icon>arrow_forward</Icon></button></div></section>
          {order && <>
            <div className="confirmation-details"><section><p className="eyebrow">Shipping destination</p><h2>{order.name}</h2><p>{order.street}<br />{order.city}, {order.state} {order.postal}<br />{order.country}</p><span>{order.delivery === 'pickup' ? 'Atelier fitting & pickup' : 'Insured express courier · Complimentary'}</span></section><section><p className="eyebrow">Order total</p><h2>{money(order.total)}</h2><p>Payment method · {order.paymentMethod === 'card' ? 'Card' : order.paymentMethod === 'wallet' ? 'Express pay' : 'Bank transfer'}</p></section></div>
            <section className="confirmation-receipt"><h2>Garments ordered</h2>{order.items.map((item, index) => { const product = catalog.products.find((entry) => entry.id === item.productId); const quantity = item.quantity || item.qty; const price = item.unitPrice ?? product?.price ?? 0; const productName = item.productName || product?.name || item.productId; const image = item.image || product?.images[0]; const colorName = item.colorName || product?.colors[item.colorIndex]?.name || product?.colors[0].name; return <div className="receipt-item" key={`${item.productId}-${item.size}-${item.colorIndex}-${index}`}>{image && <img src={image} alt="" />}<div><strong>{productName}</strong><span>{colorName} · Size {item.size} · Qty {quantity}</span></div><b>{money(price * quantity)}</b></div> })}</section>
          </>}
          <Footer onNavigate={navigate} />
        </main>
      )}

      {notice && <div className="toast" role="status"><Icon>check_circle</Icon>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><Icon>close</Icon></button></div>}
    </div>
  )
}

export default App
