import express, { Request, Response } from 'express';
import multer from 'multer';
import cors from 'cors';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3001;

app.use(cors());
app.use(express.json());

// Track active background conversions so the frontend can poll status
// if the user refreshes the page or navigates away.
interface ConversionStatus {
    startTime: number;
    fileSize: number;
    estimatedSeconds: number;
}

const activeConversions: Record<string, ConversionStatus> = {};

const safeProjectId = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, '');

const getProjectDir = (projectId: string) =>
    path.join(__dirname, '..', 'public', 'storage', 'projects', safeProjectId(projectId));

const sendJsonOnce = (res: Response, status: number, payload: object) => {
    if (!res.headersSent && !res.writableEnded) {
        res.status(status).json(payload);
    }
};

// Set up Multer for handling file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const projectId = req.params.projectId as string;
        // The path where converted files will be stored so the frontend can serve them statically
        // We will store them in the public folder of the Vite app
        const dir = getProjectDir(projectId);
        
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
    },
    filename: function (req, file, cb) {
        cb(null, 'model.ifc'); // Always name the incoming file model.ifc
    }
});

const upload = multer({ storage: storage });

app.post('/api/convert/:projectId', upload.single('file'), (req: Request, res: Response) => {
    const projectId = safeProjectId(req.params.projectId as string);
    const projectDir = getProjectDir(projectId);
    const ifcFile = path.join(projectDir, 'model.ifc');
    const xktFile = path.join(projectDir, 'model.xkt');
    const nextXktFile = path.join(projectDir, 'model.next.xkt');

    console.log(`Starting conversion for project ${projectId}...`);

    if (!req.file) {
        return sendJsonOnce(res, 400, { error: 'No file uploaded' });
    }

    try {
        if (fs.existsSync(nextXktFile)) fs.rmSync(nextXktFile, { force: true });
    } catch (error) {
        console.warn(`Could not remove stale temporary XKT for project ${projectId}`, error);
    }

    // Track this conversion globally
    const estimatedSeconds = Math.max(5, Math.round(req.file.size / (1.5 * 1024 * 1024)));
    activeConversions[projectId] = {
        startTime: Date.now(),
        fileSize: req.file.size,
        estimatedSeconds: estimatedSeconds
    };

    // Use spawn instead of exec to avoid buffer overflow on massive files.
    // Do not pass xeokit-convert's texture-stripping shortcut here: on several IFC
    // files it produced metadata-only XKT files with no renderable geometry.
    const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const convertProcess = spawn(npxCommand, ['xeokit-convert', '-s', ifcFile, '-o', nextXktFile], {
        env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=16384' },
        shell: true
    });

    convertProcess.on('error', (err) => {
        console.error(`Failed to start conversion process for project ${projectId}:`, err);
        delete activeConversions[projectId];
        sendJsonOnce(res, 500, { error: `Conversion server failed to start: ${err.message}` });
    });

    convertProcess.stdout?.on('data', (data) => {
        console.log(`[xeokit] ${data}`);
    });

    convertProcess.stderr?.on('data', (data) => {
        console.error(`[xeokit error] ${data}`);
    });

    convertProcess.on('close', (code) => {
        // Remove from active tracking
        delete activeConversions[projectId];

        if (code !== 0) {
            console.error(`Conversion failed with code ${code}`);
            return sendJsonOnce(res, 500, { error: 'Conversion failed. Please check that this IFC contains 3D geometry.' });
        }

        try {
            const stats = fs.statSync(nextXktFile);
            if (stats.size < 1024) {
                fs.rmSync(nextXktFile, { force: true });
                return sendJsonOnce(res, 500, { error: 'Conversion completed but produced an empty 3D model.' });
            }
            fs.renameSync(nextXktFile, xktFile);
        } catch (error) {
            console.error(`Could not finalize converted XKT for project ${projectId}`, error);
            return sendJsonOnce(res, 500, { error: 'Conversion finished but the model file could not be saved.' });
        }
        
        console.log(`Conversion completed for project ${projectId}`);
        sendJsonOnce(res, 200, {
            message: 'Conversion successful',
            xktUrl: `/storage/projects/${projectId}/model.xkt`
        });
    });
});

// New endpoint to check conversion status
app.get('/api/convert/status/:projectId', (req: Request, res: Response) => {
    const projectId = safeProjectId(req.params.projectId as string);
    const active = activeConversions[projectId];
    
    if (active) {
        const elapsedSeconds = (Date.now() - active.startTime) / 1000;
        let progress = 10 + (elapsedSeconds / active.estimatedSeconds) * 89;
        progress = Math.min(99, Math.max(10, progress));
        const estimatedTimeLeft = Math.max(0, active.estimatedSeconds - elapsedSeconds);
        
        return res.json({
            status: 'converting',
            progressPct: progress,
            estimatedTimeLeft: Math.round(estimatedTimeLeft)
        });
    }
    
    // If not actively converting, check if the file exists
    const xktFile = path.join(getProjectDir(projectId), 'model.xkt');
    if (fs.existsSync(xktFile)) {
        const stats = fs.statSync(xktFile);
        return res.json({
            status: 'done',
            xktUrl: `/storage/projects/${projectId}/model.xkt`,
            fileSize: stats.size,
            updatedAt: stats.mtimeMs
        });
    } else {
        return res.json({ status: 'not_found' });
    }
});

// Proxy endpoints to bypass CORS for Attendance Vendor API
function getAttendanceCredentials() {
    let baseUrl = process.env.BASE_URL || process.env.VITE_BASE_URL || 'http://117.247.199.38:8081/';
    let token = process.env.API_AUTH_TOKEN || process.env.VITE_API_AUTH_TOKEN || 'f138eb40f5109b24a12d5e256db160d3f2616af0';

    try {
        const envPath = path.join(__dirname, '..', '.env');
        if (fs.existsSync(envPath)) {
            const content = fs.readFileSync(envPath, 'utf8');
            const baseMatch = content.match(/BASE_URL\s*=\s*["']?([^"'\r\n]+)["']?/);
            const tokenMatch = content.match(/API_AUTH_TOKEN\s*=\s*["']?([^"'\r\n]+)["']?/);
            if (baseMatch && baseMatch[1]) baseUrl = baseMatch[1].trim();
            if (tokenMatch && tokenMatch[1]) token = tokenMatch[1].trim();
        }
    } catch (e) {
        // Fallback
    }
    return { baseUrl: baseUrl.replace(/\/+$/, ''), token };
}

app.get('/api/attendance/employees', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const pageSize = req.query.page_size || '1000';
        const targetUrl = `${baseUrl}/personnel/api/employees/?page_size=${pageSize}`;

        const apiRes = await fetch(targetUrl, {
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to fetch vendor employees via proxy' });
    }
});

app.get('/api/attendance/departments', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const pageSize = req.query.page_size || '1000';
        const targetUrl = `${baseUrl}/personnel/api/departments/?page_size=${pageSize}`;

        const apiRes = await fetch(targetUrl, {
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to fetch vendor departments via proxy' });
    }
});

// GET Transactions /iclock/api/transactions/
app.get('/api/attendance/transactions', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const pageSize = req.query.page_size || '1000';
        const startTime = req.query.start_time ? String(req.query.start_time) : '';
        const endTime = req.query.end_time ? String(req.query.end_time) : '';

        let targetUrl = `${baseUrl}/iclock/api/transactions/?page_size=${pageSize}`;
        if (startTime) targetUrl += `&start_time=${encodeURIComponent(startTime)}`;
        if (endTime) targetUrl += `&end_time=${encodeURIComponent(endTime)}`;

        const apiRes = await fetch(targetUrl, {
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to fetch attendance transactions via proxy' });
    }
});

// POST Employee
app.post('/api/attendance/employees', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const targetUrl = `${baseUrl}/personnel/api/employees/`;

        const apiRes = await fetch(targetUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(req.body),
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to create employee' });
    }
});

// PUT Employee by emp_code
app.put('/api/attendance/employees/:empCode', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const empCode = req.params.empCode;
        const targetUrl = `${baseUrl}/personnel/api/employees/${empCode}/`;

        const apiRes = await fetch(targetUrl, {
            method: 'PUT',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(req.body),
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to update employee' });
    }
});

// DELETE Employee by emp_code
app.delete('/api/attendance/employees/:empCode', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const empCode = req.params.empCode;
        const targetUrl = `${baseUrl}/personnel/api/employees/${empCode}/`;

        const apiRes = await fetch(targetUrl, {
            method: 'DELETE',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
        });

        if (apiRes.status === 204) {
            return res.status(204).send();
        }
        const data = await apiRes.json().catch(() => ({ message: 'Deleted' }));
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to delete employee' });
    }
});

// POST Department
app.post('/api/attendance/departments', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const targetUrl = `${baseUrl}/personnel/api/departments/`;

        const apiRes = await fetch(targetUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(req.body),
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to create department' });
    }
});

// PUT Department by dept_code
app.put('/api/attendance/departments/:deptCode', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const deptCode = req.params.deptCode;
        const targetUrl = `${baseUrl}/personnel/api/departments/${deptCode}/`;

        const apiRes = await fetch(targetUrl, {
            method: 'PUT',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(req.body),
        });

        const data = await apiRes.json();
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to update department' });
    }
});

// DELETE Department by dept_code
app.delete('/api/attendance/departments/:deptCode', async (req: Request, res: Response) => {
    try {
        const { baseUrl, token } = getAttendanceCredentials();
        const deptCode = req.params.deptCode;
        const targetUrl = `${baseUrl}/personnel/api/departments/${deptCode}/`;

        const apiRes = await fetch(targetUrl, {
            method: 'DELETE',
            headers: {
                'Authorization': `Token ${token}`,
                'Content-Type': 'application/json',
            },
        });

        if (apiRes.status === 204) {
            return res.status(204).send();
        }
        const data = await apiRes.json().catch(() => ({ message: 'Deleted' }));
        res.status(apiRes.status).json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to delete department' });
    }
});

// ============================================================================
// 3D Project Layouts Database Storage Endpoints
// ============================================================================
const inMemoryLayouts = new Map<string, any>();

const getLayoutsDir = () => {
    const dir = path.join(__dirname, '..', 'storage', 'project-3d-layouts');
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
};
const getLegacyLayoutsDir = () => path.join(__dirname, '..', 'public', 'storage', 'project-3d-layouts');

// GET all 3D layouts
app.get('/api/project-3d-layouts', (req: Request, res: Response) => {
    try {
        const dir = getLayoutsDir();
        const legacyDir = getLegacyLayoutsDir();
        const seen = new Set<string>();
        const layouts: any[] = [];

        const readFrom = (d: string) => {
            if (!fs.existsSync(d)) return;
            const files = fs.readdirSync(d).filter(f => f.endsWith('.json'));
            for (const f of files) {
                if (seen.has(f)) continue;
                seen.add(f);
                try {
                    const data = JSON.parse(fs.readFileSync(path.join(d, f), 'utf-8'));
                    if (data) layouts.push(data);
                } catch {}
            }
        };

        readFrom(dir);
        readFrom(legacyDir);
        res.json(layouts);
    } catch (err: any) {
        res.status(500).json({ error: err.message || 'Failed to list 3D layouts' });
    }
});

// GET 3D layout for a specific project
app.get('/api/project-3d-layouts/:projectCode', (req: Request, res: Response) => {
    try {
        const rawCode = req.params.projectCode;
        const code = String(Array.isArray(rawCode) ? rawCode[0] : (rawCode || '')).trim();
        if (!code) return res.status(400).json({ error: 'Project code required' });
        const memMatch = inMemoryLayouts.get(code.toUpperCase()) || inMemoryLayouts.get(safeProjectId(code).toUpperCase());
        if (memMatch) return res.json(memMatch);
        const dir = getLayoutsDir();
        const legacyDir = getLegacyLayoutsDir();
        const safeCode = safeProjectId(code);
        const filePath = path.join(dir, `${safeCode}.json`);
        const legacyFilePath = path.join(legacyDir, `${safeCode}.json`);
        
        if (fs.existsSync(filePath)) {
            const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            return res.json(data);
        }
        if (fs.existsSync(legacyFilePath)) {
            const data = JSON.parse(fs.readFileSync(legacyFilePath, 'utf-8'));
            return res.json(data);
        }

        // Try case-insensitive or searching inside layouts
        for (const searchDir of [dir, legacyDir]) {
            if (fs.existsSync(searchDir)) {
                const files = fs.readdirSync(searchDir).filter(f => f.endsWith('.json'));
                for (const f of files) {
                    try {
                        const item = JSON.parse(fs.readFileSync(path.join(searchDir, f), 'utf-8'));
                        if (
                            (item.project_code && String(item.project_code).toUpperCase() === code.toUpperCase()) ||
                            (item.project_name && String(item.project_name).toLowerCase() === code.toLowerCase())
                        ) {
                            return res.json(item);
                        }
                    } catch {}
                }
            }
        }

        res.status(404).json({ error: '3D layout not found for project' });
    } catch (err: any) {
        res.status(500).json({ error: err.message || 'Failed to get 3D layout' });
    }
});

// POST save / autosave 3D layout (In-memory cache only, no disk files)
app.post('/api/project-3d-layouts', (req: Request, res: Response) => {
    try {
        const payload = req.body;
        const projectCode = payload.project_code;
        if (!projectCode) {
            return res.status(400).json({ error: 'project_code is required' });
        }

        const record = {
            ...payload,
            updated_at: new Date().toISOString(),
        };

        const safeCode = safeProjectId(projectCode);
        inMemoryLayouts.set(safeCode.toUpperCase(), record);
        inMemoryLayouts.set(String(projectCode).toUpperCase(), record);

        if (payload.project_name && payload.project_name !== projectCode) {
            const safeName = safeProjectId(payload.project_name);
            if (safeName) {
                inMemoryLayouts.set(safeName.toUpperCase(), record);
                inMemoryLayouts.set(String(payload.project_name).toUpperCase(), record);
            }
        }

        res.json({ success: true, message: '3D layout cached in memory (Database is persistent master)', layout: record });
    } catch (err: any) {
        res.status(500).json({ error: err.message || 'Failed to save 3D layout' });
    }
});

app.listen(port, () => {
    console.log(`IFC Conversion & Proxy Server listening at http://localhost:${port}`);
    console.log(`Send POST to http://localhost:${port}/api/convert/:projectId with form-data (file=model.ifc)`);
});
