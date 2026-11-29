import { Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useCart } from '../contexts/CartContext';
import { getProducts, productImage, formatPrice } from '../services/shopService';
import ProductReviews, { Stars } from '../components/shop/ProductReviews';

function Shop() {
  const { addToCart } = useCart();
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('All');
  const [addingId, setAddingId] = useState(null);
  const [reviewing, setReviewing] = useState(null); // product whose reviews are open

  const loadProducts = () =>
    getProducts()
      .then((list) => {
        setProducts(list);
        setReviewing((open) => (open ? list.find((p) => p.id === open.id) || null : null));
      })
      .catch((e) => setError(e.message))
      .finally(() => setIsLoading(false));

  useEffect(() => {
    loadProducts();
  }, []);

  const featured = products.filter((p) => p.isFeaturedNow && p.stockQuantity > 0);

  const categories = ['All', ...new Set(products.map((p) => p.category))];
  const shown = category === 'All' ? products : products.filter((p) => p.category === category);

  const handleAdd = async (product) => {
    setAddingId(product.id);
    try {
      await addToCart(product);
    } catch (e) {
      alert(e.message); // e.g. "Only 2 left in stock"
    } finally {
      setAddingId(null);
    }
  };

  return (
    <>
      <section className="section-card hero-panel dashboard-hero" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <p className="eyebrow">Pet Shop</p>
          <h1>Care essentials</h1>
          <p>Everything your pet needs for a healthier, happier routine, curated in one calm storefront.</p>
        </div>
        <Link to="/orders" className="btn btn-secondary">My Orders</Link>
      </section>

      {error && <p style={{ color: '#d93025', fontWeight: 'bold' }}>{error}</p>}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '8px 0 16px' }}>
        {categories.map((c) => (
          <button key={c} className={`btn ${category === c ? 'btn-secondary' : 'btn-ghost'}`} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>

      {isLoading && <p>Loading products…</p>}

      {featured.length > 0 && category === 'All' && (
        <section className="section-card" style={{ background: 'linear-gradient(135deg, #fff5f7 0%, #f5f0ff 100%)' }}>
          <p className="eyebrow">⭐ Featured</p>
          <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '4px' }}>
            {featured.map((product) => (
              <div key={product.id} style={{ display: 'flex', gap: '12px', alignItems: 'center', minWidth: '240px', padding: '10px', background: 'white', borderRadius: '14px', boxShadow: '0 4px 12px rgba(18,38,63,0.06)' }}>
                <img src={productImage(product.imageUrl)} alt={product.name} style={{ width: 56, height: 56, borderRadius: 12, objectFit: 'cover' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: 'block' }}>{product.name}</strong>
                  <span style={{ color: '#ff5a79', fontWeight: 700 }}>{formatPrice(product.price)}</span>
                </div>
                <button className="btn btn-secondary" style={{ padding: '6px 10px' }} disabled={addingId === product.id} onClick={() => handleAdd(product)}>Add</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="shop-grid">
        {shown.map((product) => {
          const soldOut = product.stockQuantity === 0;
          return (
            <article key={product.id} className="shop-card">
              <img src={productImage(product.imageUrl)} alt={product.name} className="shop-card-image" />
              <div className="shop-card-body">
                <span className="eyebrow">{product.category}</span>
                <h3>{product.name}</h3>
                <button type="button" onClick={() => setReviewing(product)}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#64748b', textAlign: 'left' }}>
                  {product.ratingCount > 0 ? (
                    <><Stars value={product.ratingAverage} size="0.9rem" /> {product.ratingAverage} ({product.ratingCount}) · Reviews</>
                  ) : 'No reviews yet · Write one'}
                </button>
                <p>{product.description}</p>
                {!soldOut && product.stockQuantity <= 5 && (
                  <p style={{ color: '#b45309', fontWeight: 600, margin: '4px 0 0' }}>Only {product.stockQuantity} left</p>
                )}
                <div className="shop-card-footer">
                  <strong>{formatPrice(product.price)}</strong>
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleAdd(product)}
                    disabled={soldOut || addingId === product.id}
                    style={{ opacity: soldOut ? 0.5 : 1, cursor: soldOut ? 'not-allowed' : 'pointer' }}
                  >
                    {soldOut ? 'Out of Stock' : addingId === product.id ? 'Adding…' : 'Add to cart'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {reviewing && <ProductReviews product={reviewing} onClose={() => setReviewing(null)} onChanged={loadProducts} />}
    </>
  );
}

export default Shop;
