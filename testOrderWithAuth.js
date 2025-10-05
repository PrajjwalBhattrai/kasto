// Test script to verify order placement with proper customerId

console.log('Testing order placement with authentication...');

// Test data
const testOrderData = {
  order: {
    id: 'ORD_TEST_' + Date.now(),
    customerId: 'test_user_123', // This should be populated from authenticated user
    customerName: 'Test User',
    email: 'test@example.com',
    phone: '9841234567',
    products: [
      {
        id: 'product_1',
        name: 'Test Product',
        qty: 2,
        price: 100,
        subtotal: 200
      }
    ],
    total: 200,
    paymentStatus: 'pending',
    deliveryAddress: 'Test Address, Kathmandu, Nepal',
    date: new Date().toISOString()
  },
  customer: {
    id: 'test_user_123',
    name: 'Test User',
    email: 'test@example.com',
    phone: '9841234567',
    address: 'Test Address, Kathmandu, Nepal',
    dateJoined: new Date().toISOString()
  },
  productUpdates: []
};

async function testOrderPlacement() {
  try {
    const response = await fetch('http://localhost:3002/api/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Note: In real scenario, this would include authentication headers
      },
      credentials: 'include',
      body: JSON.stringify(testOrderData)
    });

    const result = await response.json();
    
    console.log('Response status:', response.status);
    console.log('Response data:', result);
    
    if (result.success) {
      console.log('✅ Order created successfully with ID:', result.orderId);
      console.log('✅ Test passed: Order placement working');
    } else {
      console.log('❌ Order creation failed:', result.error || result);
    }
    
  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
  }
}

testOrderPlacement();