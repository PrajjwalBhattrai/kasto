// Test the authentication check that should happen when proceeding to checkout

async function testAuthFlow() {
  console.log('Testing authentication flow...');
  
  const API_BASE = 'http://localhost:3002';
  
  try {
    // Test 1: Check /api/me endpoint without authentication
    console.log('\n1. Testing /api/me without auth...');
    const response1 = await fetch(`${API_BASE}/api/me`, {
      method: 'GET',
      credentials: 'include'
    });
    
    console.log('Status:', response1.status);
    
    if (response1.ok) {
      const data1 = await response1.json();
      console.log('Response:', data1);
      console.log('❌ Issue: /api/me returned success without authentication!');
    } else {
      console.log('✅ Correct: /api/me properly rejected unauthenticated request');
    }
    
    // Test 2: Check if server requires CSRF token
    console.log('\n2. Testing CSRF requirement...');
    const response2 = await fetch(`${API_BASE}/api/me`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    console.log('CSRF test status:', response2.status);
    const text2 = await response2.text();
    console.log('CSRF test response:', text2);
    
  } catch (error) {
    console.error('Test failed:', error);
  }
}

testAuthFlow();