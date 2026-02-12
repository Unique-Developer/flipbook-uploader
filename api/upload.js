export default async function handler(req, res) {
  // CORS headers so browser can call this from any origin
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename');

  if (req.method === 'OPTIONS') {
    // Preflight request
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const owner = process.env.GITHUB_OWNER;       // e.g. "Unique-Developer"
  const repo = process.env.GITHUB_REPO;         // e.g. "flipbook-assets"
  const branch = process.env.GITHUB_BRANCH || 'main';
  const token = process.env.GITHUB_TOKEN;       // PAT with repo contents: write
  const frontendBase = process.env.FRONTEND_BASE_URL || 'http://localhost:3000/';

  if (!owner || !repo || !token) {
    return res.status(500).json({ error: 'GitHub env vars not configured' });
  }

  try {
    // Read raw body (PDF bytes)
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);

    const contentType = req.headers['content-type'] || '';
    if (!contentType.startsWith('application/pdf')) {
      return res.status(400).json({ error: 'Only PDF files are allowed' });
    }

    const originalName = req.headers['x-filename'] || 'flipbook.pdf';

    // Build unique path in GitHub repo
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = originalName.replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const path = `catalogue/${timestamp}-${safeName}`;

    const contentBase64 = buffer.toString('base64');

    const githubUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(
      path
    )}`;

    const ghRes = await fetch(githubUrl, {
      method: 'PUT',
      headers: {
        Authorization: `token ${token}`,
        'User-Agent': 'flipbook-uploader',
        Accept: 'application/vnd.github+json',
      },
      body: JSON.stringify({
        message: `Add flipbook PDF ${originalName}`,
        content: contentBase64,
        branch,
      }),
    });

    if (!ghRes.ok) {
      const text = await ghRes.text();
      console.error('GitHub error:', ghRes.status, text);
      return res.status(500).json({ error: 'Failed to upload to GitHub', details: text });
    }

    // Raw PDF URL on GitHub
    const pdfUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`;

    // Viewer URL for your existing frontend
    const url = new URL(frontendBase);
    url.hash = `#/view?pdf=${encodeURIComponent(pdfUrl)}&title=${encodeURIComponent(originalName)}`;
    const viewerUrl = url.toString();

    return res.status(200).json({
      pdfUrl,
      viewerUrl,
      title: originalName,
      path,
    });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}


