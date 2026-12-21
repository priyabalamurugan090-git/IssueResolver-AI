import os
import json
import uuid
import base64
import io
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from pypdf import PdfReader

from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from langchain_core.messages import HumanMessage

load_dotenv()

app = FastAPI(title="MediMitra GenAI RAG Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.api_route("/", methods=["GET", "HEAD"])
def health_check():
    return {"status": "MediMitra AI Backend is running!"}

API_KEY = os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")

embeddings = GoogleGenerativeAIEmbeddings(
    model="models/gemini-embedding-001",
    google_api_key=API_KEY,
)

CHROMA_DIR = "./chroma_db"
vectorstore = Chroma(persist_directory=CHROMA_DIR, embedding_function=embeddings)

llm = ChatGoogleGenerativeAI(
    model="gemini-2.5-flash",
    temperature=0.3,
    google_api_key=API_KEY,
)

share_links = {}

class ChatRequest(BaseModel):
    user_id: str = "demo_user"
    question: str
    language: str = "English"

@app.post("/api/upload-report")
async def upload_report(file: UploadFile = File(...), user_id: str = Form("demo_user")):
    try:
        content = await file.read()
        filename_lower = (file.filename or "").lower()
        extracted_text = ""

        prompt_instructions = """
        You are a compassionate, clear medical AI companion. Analyze this medical report/prescription and return ONLY valid JSON with these exact keys:
        - "summary": Simple, patient-friendly explanation of the report in 3-4 sentences.
        - "diet_plan": List of objects with {"meal": "Breakfast/Lunch/Dinner/Snack", "time": "e.g. 8:00 AM", "foods": "Recommended foods"}.
        - "dos": List of 4 clear health Do's based on the report.
        - "donts": List of 4 clear health Don'ts based on the report.
        - "exercises": List of 3 safe exercise suggestions.
        """

        if filename_lower.endswith((".png", ".jpg", ".jpeg", ".webp")):
            mime_type = "image/png" if filename_lower.endswith(".png") else "image/jpeg"
            b64_img = base64.b64encode(content).decode("utf-8")
            message = HumanMessage(
                content=[
                    {"type": "text", "text": prompt_instructions + "\nRead all lab values/medicines from this image and generate the JSON."},
                    {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64_img}"}},
                ]
            )
            response = llm.invoke([message])
            extracted_text = f"Medical Image Report ({file.filename}): " + str(response.content)
        else:
            if filename_lower.endswith(".pdf"):
                reader = PdfReader(io.BytesIO(content))
                for page in reader.pages:
                    extracted_text += page.extract_text() or ""
            else:
                extracted_text = content.decode("utf-8", errors="ignore")

            if not extracted_text.strip():
                extracted_text = f"Uploaded medical document: {file.filename}"

            response = llm.invoke(f"{prompt_instructions}\n\nReport Text:\n{extracted_text[:4000]}")

        try:
            splitter = RecursiveCharacterTextSplitter(chunk_size=500, chunk_overlap=50)
            chunks = splitter.create_documents(
                [extracted_text],
                metadatas=[{"user_id": user_id, "source": file.filename or "report"}]
            )
            vectorstore.add_documents(chunks)
        except Exception as db_err:
            print("ChromaDB warning:", db_err)

        raw = str(response.content).replace("```json", "").replace("```", "").strip()
        try:
            structured_data = json.loads(raw)
        except Exception:
            structured_data = {"summary": raw, "diet_plan": [], "dos": [], "donts": [], "exercises": []}

        return {"filename": file.filename, "analysis": structured_data}
    except Exception as e:
        print("Upload error:", str(e))
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/chat")
async def rag_chat(req: ChatRequest):
    try:
        try:
            docs = vectorstore.similarity_search(req.question, k=3, filter={"user_id": req.user_id})
            context = "\n".join([d.page_content for d in docs]) if docs else "No reports uploaded yet."
        except Exception:
            context = "No reports uploaded yet."

        lang_instruction = {
            "English": "Reply in clear, simple, supportive English.",
            "Tamil": "Reply strictly in natural, easy-to-understand Tamil script.",
            "Tanglish": "Reply in natural conversational Tanglish (Tamil words written in English letters mixed with simple English medical terms)."
        }.get(req.language, "Reply in simple English.")

        prompt = f"""
        You are MediMitra, a friendly AI Healthcare Companion.
        Use the patient's medical report context below to answer their question accurately and warmly.
        {lang_instruction}
        Always remind them gently to confirm medication changes with their doctor.

        Patient Report Context:
        {context}

        User Question: {req.question}
        """
        response = llm.invoke(prompt)
        return {"answer": response.content, "language": req.language}
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/locker/share")
async def create_share_link(user_id: str = "demo_user"):
    token = str(uuid.uuid4())[:8]
    share_links[token] = {"user_id": user_id, "expires_in": "24 hours"}
    return {"share_url": f"https://netlify.app{token}", "expires_in": "24 hours"}
