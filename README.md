# CampusTrace: AI-Powered Spatiotemporal Property Verification Platform

![CampusTrace Status](https://img.shields.io/badge/Status-Active_Development-brightgreen)
![License](https://img.shields.io/badge/License-Apache_2.0-blue)
![Architecture](https://img.shields.io/badge/Architecture-Edge_AI_%7C_PWA_%7C_IoT-purple)

**CampusTrace** is an enterprise-grade B2B Software-as-a-Service (SaaS) platform designed to modernize and mathematically optimize the management of lost and found assets within high-density educational institutions. 

By combining Edge AI, sophisticated spatiotemporal modeling, and physical IoT integrations, CampusTrace eliminates the administrative friction and legal liabilities (e.g., Section 71 of the Indian Contract Act) of traditional analog asset management. It is meticulously engineered for strict compliance with the **Digital Personal Data Protection (DPDP) Act of 2023**, utilizing 100% on-premises AI inference to prevent data exfiltration.

---

## 📖 Table of Contents
1. [Core Capabilities & Features](#-core-capabilities--features)
2. [System Architecture](#-system-architecture)
3. [Technology Stack](#-technology-stack)
4. [Hardware Integrations](#-hardware-integrations)
5. [Legal & Security Middleware](#-legal--security-middleware)
6. [Getting Started (Developer Guide)](#-getting-started-developer-guide)

---

## 🚀 Core Capabilities & Features

### 1. 'Secret Key' Claims, Decided by Security Staff
Finders write a non-obvious "Secret Key" detail about the item. A student who claims it must describe that detail, and security staff see both side by side with the photo.
- **Approve**: the student gets a one-time pickup code, and the item leaves the feed.
- **Reject**: the claim is closed. Each student can claim an item only once, so nobody can keep guessing.
- **Hand over**: staff check the student's ID card and enter their pickup code. The record keeps who approved and who handed over.

The AI does not decide claims. In testing it approved every claim it was given, including four false ones.

### 2. Spatiotemporal Match Probability Modeling
Ditches deterministic, exact-match queries in favor of a probabilistic approach. Synthesizes spatial displacement (via the **Haversine formula**) and temporal decay (exponential decline of pedestrian movement probability) to suggest found items to someone who lost one, despite GPS drift and delays. It only ranks suggestions.

### 3. PII Redaction Pipeline
Automatically protects students from DPDP Act violations. An in-memory OCR stream powered by `tesseract.js` scans uploaded images for sensitive government formats (e.g., PAN Cards, Aadhaar Cards). Matching coordinates are aggressively blurred using Gaussian processing *before* the image is ever written to disk.

---

## 🏗 System Architecture

The ecosystem relies on a three-tier architecture ensuring rapid front-end response times, highly selective database queries, and secure, localized AI inference.

```mermaid
graph TD
    A[Mobile PWA Client] -->|React / WebRTC / Auth| B(Node.js / TS Controller)
    B -->|Fast-Path APIs| C[(MongoDB Database)]
    B <-->|Secure Internal POST| D{Python VLV Microservice}
    
    subgraph IoT Edge
    E[Amnesty Drop-Box] -->|MQTT Telemetry| B
    E -.->|Sensors| F(Load Cell & RFID)
    end
    
    subgraph Local Inference Zone
    D -->|Moondream2| G(Vision-Language Model)
    D -->|GLiNER| H(NLP Entity Extraction)
    end
    
    subgraph Database Layer
    C --> I(GeoJSON / 2dsphere Indexes)
    C --> J(Extracted Tags Array)
    end
```

---

## 🛠 Technology Stack

| Domain | Technology / Framework | Function |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS 4 | Mobile-First Progressive Web App. Offline support & dynamic UI. |
| **Backend Core** | Node.js, Express, TypeScript | Business logic, staff claim review, and API ingestion. |
| **AI Microservice** | Python, FastAPI, PyTorch | Edge deployment of VLM & NLP models. |
| **Vision Model (VLM)** | Moondream2 (1.8B params) | Describes photos of found items for security staff. |
| **NLP Model** | GLiNER | Not used by the app at the moment. It supported the AI claim check that staff review replaced. |
| **Database** | MongoDB | Spatiotemporal storage using `$geoNear` aggregation pipelines. |
| **Image Processing** | Sharp, Tesseract.js | In-memory PII redaction and Gaussian blurring. |

---

## 📦 Hardware Integrations: Amnesty Drop-Boxes

To provide frictionless 24/7 service, the architecture supports automated steel receptacles equipped with:
- **IoT Modules**: Submitting JSON payloads via MQTT over campus networks.
- **Sensors**: Internal RFID scanners for institutional assets and load cells to verify deposit weights.
- **Redundancy**: Onboard Non-Volatile Memory (NVMe) and Real-Time Clocks (RTC) to buffer payloads during network blackouts, maintaining an immutable chronological chain of custody.

---

## 🛡 Legal & Security Middleware

1. **DPDP Act 2023 Compliance**: Incorporates automated data minimization. 30 days after a successful handover, all PII linking a student to an asset is irreversibly cryptographically shredded.
2. **Indian Contract Act 1872 (Sec 71)**: Drop-box ingestion instantly transfers bailee liability from the student finder to the institution, removing legal friction for good Samaritans.
3. **Dynamic QR Asset Tracking**: For enterprise hardware, rotating cryptographic hashes bypass probabilistic engines, instantly updating the asset registry upon scanning.

---

## 💻 Getting Started (Developer Guide)

### Prerequisites
- **Node.js** (v18+)
- **Python** 3.10 to 3.12 & `uv` or `pip`
- **MongoDB** instance running locally or via Atlas. With Docker: `docker run -d --name campustrace-mongo -p 127.0.0.1:27017:27017 mongo:8`
- C++ Build tools (required for `sharp` compilation on some platforms).

### 1. Repository Setup

Clone the repository and install frontend/Node.js dependencies:
```bash
git clone https://github.com/DevOpsDreamer/Campus---Lost-and-Found.git
cd Campus---Lost-and-Found
npm install
```

### 2. Environment Variables

Optional for local development, where every setting has a default. To change one, copy the template and edit it:
```bash
cp .env.example .env
```

### 3. Python AI Microservice Setup

Navigate to the python service and initialize the virtual environment:
```bash
cd backend/python-vlv-service
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Mac/Linux:
source venv/bin/activate

pip install -r requirements.txt
cd ../..
```

### 4. Run the Full Stack Concurrently

The repository is configured to launch the Vite frontend, the Node.js TypeScript controller, and the Python FastAPI service simultaneously using `concurrently`.

From the root directory, run:
```bash
npm start
```
- **Frontend App**: `http://localhost:3000` (or local IP)
- **Node Backend**: `http://127.0.0.1:5050` (the website reaches it through `/api`)
- **Python AI API**: `http://127.0.0.1:8000/docs`

> [!NOTE] 
> On the very first run, the Python microservice will download the `moondream2` and `GLiNER` models (~3-4 GB). Please ensure you have sufficient disk space and a stable internet connection.

### 5. Log In

- **Students** log in with a code sent to their campus email. Without a mail server in `.env`, the code is printed in the terminal running `npm start`.
- **Security staff** need an account. This asks for a PIN and also resets an existing one:
```bash
npm run staff:add -- SEC-001
```

### 6. Run the Tests

With MongoDB running (the tests use their own temporary database):
```bash
npm test
```

---

## 📑 References & Architecture Documents
For an in-depth understanding of the mathematical models, database schemas, and enterprise analytics formulation, refer to the included master specification:
- [`CampusTrace PWA System Specification.md`](./CampusTrace%20PWA%20System%20Specification.md)
- [`backend/architecture.md`](./backend/architecture.md)
