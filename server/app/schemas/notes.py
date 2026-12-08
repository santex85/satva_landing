from datetime import datetime

from pydantic import ConfigDict, BaseModel, EmailStr, Field


class NoteAuthorOut(BaseModel):
    id: int
    email: EmailStr

    model_config = ConfigDict(from_attributes=True)


class LeadNoteOut(BaseModel):
    id: int
    body: str
    created_at: datetime
    updated_at: datetime | None
    author: NoteAuthorOut

    model_config = ConfigDict(from_attributes=True)


# Ограничение длины заметки: раньше принималось сколько угодно (100 000+ символов).
NOTE_MAX_LENGTH = 10000


class LeadNoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=NOTE_MAX_LENGTH)


class LeadNoteUpdate(BaseModel):
    body: str = Field(min_length=1, max_length=NOTE_MAX_LENGTH)
