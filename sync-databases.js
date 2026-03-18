const { Pool } = require('pg');

async function syncDatabases() {
  // Dev database (current environment)
  const devPool = new Pool({ 
    connectionString: process.env.DATABASE_URL 
  });
  
  // For now, we'll just count vacancies in the current DB
  try {
    const result = await devPool.query(
      'SELECT COUNT(*) as total FROM vacancies WHERE isActive = true'
    );
    console.log(`Total active vacancies in database: ${result.rows[0].total}`);
    
    // Get sample of vacancies
    const samples = await devPool.query(
      'SELECT id, title, company, createdAt FROM vacancies WHERE isActive = true LIMIT 5'
    );
    console.log('\nSample vacancies:');
    samples.rows.forEach(v => {
      console.log(`  - [${v.id}] ${v.title} (${v.company})`);
    });
    
  } catch (e) {
    console.error('Error:', e.message);
  } finally {
    await devPool.end();
  }
}

syncDatabases();
