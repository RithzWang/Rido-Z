const express = require('express');
const linkedRoleRoutes = require('./linked-role.js');

const app = express();

app.get('/', (req, res) => {
  res.send("I'm alive");
});

// Add your Linked Roles routes to the same Express server
app.use('/', linkedRoleRoutes);

app.listen(process.env.PORT || 8000, () => {
  console.log('Web server is running');
});

module.exports = app;