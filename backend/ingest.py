import json
import os
from dotenv import load_dotenv
from langchain_core.documents import Document
from langchain_google_genai import GoogleGenerativeAIEmbeddings
from langchain_community.vectorstores import Chroma

load_dotenv()

def ingest_data():
    with open("data/knowledge_base.json", "r", encoding="utf-8") as f:
        items = json.load(f)

    documents = []
    for item in items:
        steps_text = "\n".join([f"- {s}" for s in item["steps"]])
        content = (
            f"Service: {item['service']}\n"
            f"Category: {item['category']}\n"
            f"Issue: {item['issue']}\n"
            f"Symptoms: {item['symptoms']}\n"
            f"Steps:\n{steps_text}"
        )
        metadata = {
            "id": item["id"],
            "service": item["service"],
            "category": item["category"],
            "technician_alert": item["technician_alert"]
        }
        documents.append(Document(page_content=content, metadata=metadata))

    embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")

    vectorstore = Chroma.from_documents(
        documents=documents,
        embedding=embeddings,
        persist_directory="./chroma_db"
    )
    print(f"Successfully loaded {len(documents)} troubleshooting guides into ChromaDB!")

if __name__ == "__main__":
    ingest_data()
