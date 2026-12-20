import json
import os
import traceback
from typing import Optional
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from google import genai
from google.genai import types
from langchain_google_genai import GoogleGenerativeAIEmbeddings
from langchain_community.vectorstores import Chroma

load_dotenv()

app = FastAPI(title="Issue Resolver AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
vectorstore = Chroma(persist_directory="./chroma_db", embedding_function=embeddings)
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

class QueryRequest(BaseModel):
    query: Optional[str] = None
    message: Optional[str] = None
    service: Optional[str] = "Computer"
    device: Optional[str] = None
    category: Optional[str] = ""

@app.get("/")
def health_check():
    return {"status": "Issue Resolver AI Backend is running!"}

@app.post("/ask")
def ask_issue(req: QueryRequest):
    try:
        user_query = req.query or req.message or ""
        selected_service = req.device or req.service or "Computer"
        if "mobile" in selected_service.lower() or "android" in selected_service.lower():
            selected_service = "Mobile"
        else:
            selected_service = "Computer"

        docs = vectorstore.similarity_search(
            user_query,
            k=2,
            filter={"service": selected_service}
        )

        context = "\n\n---\n\n".join([d.page_content for d in docs]) if docs else "No exact match in database."
        needs_tech = any(d.metadata.get("technician_alert", False) for d in docs)

        prompt = f"""
You are 'Issue Resolver AI', an expert, friendly real-world tech support assistant.
The user has selected the service: {selected_service} (Category: {req.category}).
Strictly provide solutions ONLY for {selected_service}. Never mix Computer and Mobile instructions.
If the user writes in Tanglish (Tamil + English), reply in clear, natural Tanglish. If in English, reply in clear English.

Retrieved Knowledge Base Context:
{context}

User Question: {user_query}

Return your response strictly in valid JSON format with these exact keys:
{{
  "answer": "A short, reassuring 1-2 sentence summary of the fix.",
  "steps": [
    "Clear action for step 1",
    "Clear action for step 2",
    "Clear action for step 3"
  ],
  "technician_alert": {str(needs_tech).lower()}
}}
"""

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json"
            )
        )

        parsed = json.loads(response.text.strip())
        return parsed

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
