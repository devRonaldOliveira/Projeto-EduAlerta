from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.attendance import class_attendance_router, router as attendance_router
from app.api.routes.classes import router as classes_router
from app.api.routes.health import router as health_router
from app.api.routes.students import router as students_router
from app.api.routes.auth import router as auth_router
from app.api.routes.follow_up_cases import router as follow_up_cases_router
from app.api.routes.interventions import router as interventions_router
from app.api.routes.next_actions import router as next_actions_router
from app.core.config import get_settings


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="API do projeto EduAlerta.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "https://projeto-edualerta-frontend.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(follow_up_cases_router)
app.include_router(interventions_router)
app.include_router(next_actions_router)
app.include_router(classes_router)
app.include_router(students_router)
app.include_router(attendance_router)
app.include_router(class_attendance_router)

