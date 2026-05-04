const sql = require("mssql");

const config = {
  user: "sa",
  password: "123456",
  server: "LENOVO",   // machine name
  database: "project",
  options: {
    encrypt: false,
    trustServerCertificate: true
  },
  instanceName: "SQLEXPRESS"  
};
const poolPromise = sql.connect(config)
  .then((pool) => {
    console.log("Connected to SQL Server");
    return pool;
  })
  .catch(err => console.log("DB Error:", err));

const query = async (strings, ...values) => {
  await poolPromise;
  return sql.query(strings, ...values);
};

module.exports = {
  ...sql,
  query,
  poolPromise,
};
